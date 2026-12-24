"""Submitting and reading an extraction, with fakes for every port."""

from datetime import datetime, timedelta
from uuid import UUID

import pytest
from structlog.testing import capture_logs

from formlens.extractions.domain.exceptions import (
    ExtractionNotCancellable,
    ExtractionNotFound,
    QueueFull,
    TemplateMissing,
    UploadEmpty,
    UploadTooLarge,
    UploadUnsupported,
)
from formlens.extractions.domain.model import Extraction, ExtractionSort, ExtractionStatus, SortOrder
from formlens.extractions.service_layer.service import utc_now
from tests.extractions.factories import NOW, TEMPLATE_ID, ExtractionFactory, TemplateSnapshotFactory
from tests.extractions.fakes import PDF, FakeExtractionRepository
from tests.extractions.harness import Harness


def test_a_submitted_document_is_queued_as_pending_with_a_copy_of_the_template() -> None:
    harness = Harness()
    snapshot = TemplateSnapshotFactory.build(version=4, name="Invoice v4")
    harness.catalog.snapshots[TEMPLATE_ID] = snapshot

    extraction = harness.service.submit(PDF, TEMPLATE_ID)

    stored = harness.stored(extraction)
    assert (stored.status, stored.attempts, stored.created_at) == (ExtractionStatus.PENDING, 0, NOW)
    assert stored.template == snapshot
    assert (stored.template.version, stored.template.name) == (4, "Invoice v4")
    assert harness.repository.read_input(extraction.id) == PDF
    assert extraction.id.version == 7


def test_a_queued_document_marks_the_template_as_used_at_the_extractions_creation_time() -> None:
    harness = Harness()

    extraction = harness.service.submit(PDF, TEMPLATE_ID)

    assert harness.catalog.marked == [(TEMPLATE_ID, extraction.created_at)]
    assert extraction.created_at == NOW


def test_every_submission_marks_the_template_again() -> None:
    harness = Harness()

    harness.submit()
    second = harness.submit()

    assert [at for _, at in harness.catalog.marked] == [NOW, second.created_at]


def test_a_template_is_not_marked_when_the_queue_refuses_the_document() -> None:
    harness = Harness(max_pending=1)
    harness.submit()
    marked_before = list(harness.catalog.marked)

    with pytest.raises(QueueFull):
        harness.submit()

    assert marked_before == [(TEMPLATE_ID, NOW)]
    assert harness.catalog.marked == marked_before


def test_a_template_is_not_marked_when_the_upload_or_the_template_is_refused() -> None:
    harness = Harness()

    with pytest.raises(UploadEmpty):
        harness.service.submit(b"", TEMPLATE_ID)
    with pytest.raises(TemplateMissing):
        harness.service.submit(PDF, UUID(int=999))

    assert harness.catalog.marked == []


def test_the_copy_does_not_change_when_the_template_does() -> None:
    harness = Harness()
    extraction = harness.service.submit(PDF, TEMPLATE_ID)

    harness.catalog.snapshots[TEMPLATE_ID] = TemplateSnapshotFactory.build(version=2, name="Edited")
    del harness.catalog.snapshots[TEMPLATE_ID]

    assert harness.stored(extraction).template.version == 1


def test_a_refused_upload_is_reported_before_the_template_is_looked_up() -> None:
    harness = Harness()

    with pytest.raises(UploadEmpty):
        harness.service.submit(b"", UUID(int=999))  # the template does not exist either
    with pytest.raises(UploadUnsupported):
        harness.service.submit(b"plain text", TEMPLATE_ID)

    assert harness.repository.count_pending() == 0


def test_an_unknown_template_is_reported_and_nothing_is_queued() -> None:
    harness = Harness()

    with pytest.raises(TemplateMissing):
        harness.service.submit(PDF, UUID(int=999))

    assert harness.repository.count_pending() == 0


def test_a_full_queue_refuses_the_submission_and_says_when_to_retry() -> None:
    harness = Harness(max_pending=2)
    harness.submit()
    harness.submit()

    with pytest.raises(QueueFull) as raised:
        harness.submit()

    assert raised.value.retry_after_seconds > 0
    assert harness.repository.count_pending() == 2


def test_submitting_logs_the_ids_and_the_size_but_not_the_document() -> None:
    harness = Harness()

    with capture_logs() as logs:
        extraction = harness.service.submit(PDF + b" SECRET-MARKER", TEMPLATE_ID)

    [line] = [entry for entry in logs if entry["event"] == "extraction_enqueued"]
    assert line["extraction_id"] == str(extraction.id)
    assert line["file_size_bytes"] == len(PDF) + len(b" SECRET-MARKER")
    assert "SECRET-MARKER" not in str(logs)


def test_a_failing_mark_used_still_returns_the_stored_extraction_and_logs_it_once() -> None:
    harness = Harness()
    harness.catalog.mark_error = RuntimeError("database is locked")

    with capture_logs() as logs:
        extraction = harness.service.submit(PDF, TEMPLATE_ID)

    assert harness.stored(extraction) == extraction
    assert harness.repository.count_pending() == 1
    [failure] = [entry for entry in logs if entry["log_level"] == "error"]
    assert failure["event"] == "template_mark_used_failed"
    assert (failure["extraction_id"], failure["template_id"]) == (str(extraction.id), str(TEMPLATE_ID))
    assert failure["exc_info"] is True
    [enqueued] = [entry for entry in logs if entry["event"] == "extraction_enqueued"]
    assert enqueued["extraction_id"] == str(extraction.id)


def test_an_interrupt_in_mark_used_is_not_swallowed() -> None:
    class Interrupted(BaseException):  # stands for KeyboardInterrupt or SystemExit
        pass

    harness = Harness()
    harness.catalog.mark_error = Interrupted()

    with pytest.raises(Interrupted):
        harness.service.submit(PDF, TEMPLATE_ID)

    assert harness.repository.count_pending() == 1


def test_a_stored_extraction_is_read_back() -> None:
    harness = Harness()
    extraction = harness.submit()

    assert harness.service.get(extraction.id) == extraction


def test_an_unknown_extraction_is_not_found() -> None:
    with pytest.raises(ExtractionNotFound):
        Harness().service.get(UUID(int=5))


def test_a_finished_extraction_is_gone_once_its_time_to_live_has_passed_even_before_the_purge() -> None:
    harness = Harness()
    extraction = harness.submit()
    assert harness.processor.run_once()
    finished_at = harness.stored(extraction).finished_at
    assert finished_at is not None

    harness.clock.now = finished_at + harness.ttl - timedelta(seconds=1)
    assert harness.service.get(extraction.id).status is ExtractionStatus.COMPLETED
    harness.clock.now = finished_at + harness.ttl

    with pytest.raises(ExtractionNotFound):
        harness.service.get(extraction.id)
    assert harness.repository.get(extraction.id) is not None  # still stored: the purge has not run


def test_a_page_drops_a_finished_extraction_at_its_time_to_live_and_counts_without_it() -> None:
    harness = Harness()
    finished_at = NOW - timedelta(hours=1)
    old = ExtractionFactory.build(id=UUID(int=1), status=ExtractionStatus.COMPLETED, finished_at=finished_at)
    harness.repository.add(old, b"", max_pending=10)
    harness.clock.now = finished_at + harness.ttl - timedelta(microseconds=1)

    before = harness.service.page(
        statuses=[], template_id=None, sort=ExtractionSort.CREATED_AT, order=SortOrder.DESC, limit=10, offset=0
    )
    harness.clock.now = finished_at + harness.ttl
    after = harness.service.page(
        statuses=[], template_id=None, sort=ExtractionSort.CREATED_AT, order=SortOrder.DESC, limit=10, offset=0
    )

    assert before == ([old], 1)
    assert after == ([], 0)


def test_a_page_keeps_extractions_that_have_not_finished_however_old() -> None:
    harness = Harness()
    waiting = ExtractionFactory.build(id=UUID(int=1), created_at=NOW - timedelta(days=100))
    harness.repository.add(waiting, b"", max_pending=10)

    items, total = harness.service.page(
        statuses=[], template_id=None, sort=ExtractionSort.CREATED_AT, order=SortOrder.DESC, limit=10, offset=0
    )

    assert (items, total) == ([waiting], 1)


def test_a_status_given_twice_is_the_same_as_given_once() -> None:
    harness = Harness()
    failed = ExtractionFactory.build(id=UUID(int=1), status=ExtractionStatus.FAILED, finished_at=NOW)
    pending = ExtractionFactory.build(id=UUID(int=2))
    for extraction in (failed, pending):
        harness.repository.add(extraction, b"", max_pending=10)

    twice = harness.service.page(
        statuses=[ExtractionStatus.FAILED, ExtractionStatus.FAILED],
        template_id=None,
        sort=ExtractionSort.CREATED_AT,
        order=SortOrder.DESC,
        limit=10,
        offset=0,
    )
    once = harness.service.page(
        statuses=[ExtractionStatus.FAILED],
        template_id=None,
        sort=ExtractionSort.CREATED_AT,
        order=SortOrder.DESC,
        limit=10,
        offset=0,
    )

    assert twice == once == ([failed], 1)


@pytest.mark.parametrize(
    ("order", "expected"),
    [pytest.param(SortOrder.ASC, [3, 1, 2], id="asc"), pytest.param(SortOrder.DESC, [2, 1, 3], id="desc")],
)
def test_a_page_is_ordered_as_the_caller_asks(order: SortOrder, expected: list[int]) -> None:
    harness = Harness()
    for n, filename in ((1, "b.pdf"), (2, "c.pdf"), (3, "a.pdf")):
        extraction = ExtractionFactory.build(id=UUID(int=n), filename=filename, created_at=NOW + timedelta(seconds=n))
        harness.repository.add(extraction, b"", max_pending=10)

    items, _ = harness.service.page(
        statuses=[], template_id=None, sort=ExtractionSort.FILENAME, order=order, limit=10, offset=0
    )

    assert [item.id for item in items] == [UUID(int=n) for n in expected]


def test_the_default_clock_is_aware_utc() -> None:
    assert utc_now().utcoffset() == timedelta(0)


def test_an_upload_over_the_limit_names_the_limit() -> None:
    error = UploadTooLarge(25)

    assert (error.limit_mb, str(error)) == (25, "The file is larger than 25 MB.")


# --- the file name ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("given", "kept"),
    [
        pytest.param("invoice_118_2026.pdf", "invoice_118_2026.pdf", id="plain"),
        pytest.param("C:\\fakepath\\invoice.pdf", "invoice.pdf", id="windows-path"),
        pytest.param("scans/invoice.pdf", "invoice.pdf", id="slash-path"),
        pytest.param("x" * 300, "x" * 255, id="too-long"),
        pytest.param("dir/", None, id="no-name-left"),
        pytest.param(None, None, id="none"),
    ],
)
def test_a_submission_keeps_only_the_last_part_of_the_file_name(given: str | None, kept: str | None) -> None:
    harness = Harness()

    extraction = harness.service.submit(PDF, TEMPLATE_ID, filename=given)

    assert extraction.filename == kept
    assert harness.stored(extraction).filename == kept


def test_the_file_name_is_never_logged() -> None:
    harness = Harness()

    with capture_logs() as logs:
        harness.service.submit(PDF, TEMPLATE_ID, filename="jan_kowalski_medical.pdf")

    assert "jan_kowalski_medical" not in str(logs)


# --- cancel ----------------------------------------------------------------------------------------


def test_cancelling_a_waiting_extraction_returns_it_cancelled_now_and_drops_its_upload() -> None:
    harness = Harness()
    extraction = harness.submit()

    cancelled = harness.service.cancel(extraction.id)

    assert (cancelled.status, cancelled.finished_at) == (ExtractionStatus.CANCELLED, harness.clock.now)
    assert harness.stored(extraction) == cancelled
    assert harness.repository.read_input(extraction.id) is None


def test_cancelling_is_logged_with_the_id() -> None:
    harness = Harness()
    extraction = harness.submit()

    with capture_logs() as logs:
        harness.service.cancel(extraction.id)

    [line] = [entry for entry in logs if entry["event"] == "extraction_cancelled"]
    assert line["extraction_id"] == str(extraction.id)


def test_cancelling_an_unknown_extraction_is_not_found() -> None:
    with pytest.raises(ExtractionNotFound, match=str(UUID(int=99))):
        Harness().service.cancel(UUID(int=99))


def test_cancelling_an_extraction_past_its_time_to_live_is_not_found() -> None:
    harness = Harness()
    extraction = harness.submit()
    harness.service.cancel(extraction.id)
    harness.clock.advance(hours=24)

    with pytest.raises(ExtractionNotFound, match=str(extraction.id)):
        harness.service.cancel(extraction.id)


def test_cancelling_a_completed_extraction_is_refused_and_changes_nothing() -> None:
    harness = Harness()
    extraction = harness.submit()
    harness.processor.run_once()
    completed = harness.stored(extraction)

    with pytest.raises(ExtractionNotCancellable, match="is completed"):
        harness.service.cancel(extraction.id)

    assert harness.stored(extraction) == completed


class WorkerWinsRepository(FakeExtractionRepository):
    """A worker completes the job between the service's read and its cancel."""

    def cancel_if_unfinished(self, extraction_id: UUID, now: datetime) -> Extraction | None:
        taken = self.claim_next(now)
        assert taken is not None
        self.finish_if_running(taken.complete({}, now))
        return super().cancel_if_unfinished(extraction_id, now)


def test_a_job_that_ends_between_the_read_and_the_cancel_is_refused_with_the_status_it_ended_in() -> None:
    harness = Harness(repository=WorkerWinsRepository())
    extraction = harness.submit()

    with pytest.raises(ExtractionNotCancellable, match="is completed"):
        harness.service.cancel(extraction.id)

    assert harness.stored(extraction).status is ExtractionStatus.COMPLETED
