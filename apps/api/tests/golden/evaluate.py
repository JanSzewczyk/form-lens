"""`make evaluate`: read the golden set with the real parser and the local model, and score the answers.

    uv run python -m tests.golden.evaluate [--limit N | --per-template N] [--refresh-text] [--output PATH]

It needs what the service needs: the downloaded document model (`make download-models`) and a running Ollama with
the model of `LLM_MODEL` pulled (see docs/how-to/run-the-llm.md). It stops with a clear message, and a non-zero
exit status, when either is missing; it never prints numbers from a run that did not happen.

The parsed text of each document is cached under `.golden/text/` (the key holds a hash of the file), so a change
of prompt or model is measured without running the document model again. `--refresh-text` parses again.

The report (`.golden/report.md`) has the setup, the two measures per template, file type and field, and ten wrong
fields with the text the model was given; the JSON file next to it has every expected and returned value. The
documents are synthetic, so both may be committed (docs/evaluations/).
"""

import argparse
import hashlib
import json
import sys
from collections import Counter
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final
from uuid import UUID

import httpx2

from formlens.config import Settings
from formlens.extractions.adapters.ollama_extractor import PROMPT_VERSION, OllamaFieldExtractor
from formlens.extractions.adapters.parsing_text_source import ParsingTextSource
from formlens.extractions.domain.exceptions import JobError
from formlens.extractions.domain.model import SnapshotField, TemplateSnapshot
from formlens.extractions.domain.ports import FieldExtractor, TextSource
from formlens.parsing.exceptions import ModelUnavailable
from formlens.parsing.service import DocumentService
from formlens.parsing.slots import ParseSlots
from formlens.templates.json_schema import build_json_schema
from formlens.templates.models import TemplateField
from tests.golden.generator import GoldenDocument, generate
from tests.golden.scoring import Report, render_errors, render_markdown, render_table, score_document
from tests.golden.templates import TEMPLATES

CACHE_DIR: Final = Path(".golden") / "text"
DEFAULT_OUTPUT: Final = Path(".golden") / "report.md"
EXIT_NOT_READY: Final = 2
ERRORS_SHOWN: Final = 10


class NotReadyError(Exception):
    """Something the run needs is missing; the message says what to do."""


def snapshot(key: str, fields: Sequence[TemplateField]) -> TemplateSnapshot:
    """Return the template as the extraction sees it: plain fields and the generated schema."""
    return TemplateSnapshot(
        template_id=_uuid_of(key),
        version=1,
        name=key,
        fields=tuple(SnapshotField(f.name, f.type.value, f.description, f.required) for f in fields),
        json_schema=build_json_schema(fields),
    )


def _uuid_of(key: str) -> Any:

    return UUID(bytes=hashlib.sha256(key.encode()).digest()[:16])


def cached_text(source: TextSource, directory: Path, *, refresh: bool) -> Callable[[GoldenDocument], str]:
    """Return a function that reads a document's text, from `directory` when it was read before."""

    def read(document: GoldenDocument) -> str:
        digest = hashlib.sha256(document.content).hexdigest()[:16]
        path = directory / f"{document.id}-{digest}.txt"
        if path.exists() and not refresh:
            return path.read_text(encoding="utf-8")
        text = source.extract_text(document.content)
        directory.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return text

    return read


def evaluate(
    documents: Sequence[GoldenDocument], text_of: Callable[[GoldenDocument], str], extractor: FieldExtractor
) -> Report:
    """Run every document through the extractor and score the answers."""
    report = Report()
    for document in documents:
        fields = TEMPLATES[document.template]
        types = {f.name: f.type.value for f in fields}
        actual: dict[str, Any] | None = None
        text: str | None = None
        cause: str | None = None
        try:
            text = text_of(document)
            actual = extractor.extract(text, snapshot(document.template, fields))
        except JobError as error:  # the failure is counted with the word that names its cause, never its message
            cause = f"{type(error).__name__}: {error.cause_type or 'unknown'}"
        report.add(
            score_document(
                document.id, document.expected, actual, types, template=document.template, kind=document.kind
            ),
            failed=actual is None,
            cause=cause,
            text=text,
        )
    return report


def select(
    documents: Sequence[GoldenDocument], *, limit: int | None = None, per_template: int | None = None
) -> list[GoldenDocument]:
    """Return the first `limit` documents, or the first `per_template` of each template, or all of them.

    The set is ordered by template, so `limit=10` holds consent forms only; `per_template` spreads a quick run.
    """
    if per_template is None:
        return list(documents[:limit])
    taken: Counter[str] = Counter()
    chosen = []
    for document in documents:
        if taken[document.template] < per_template:
            taken[document.template] += 1
            chosen.append(document)
    return chosen


def full_name(model: str) -> str:
    """Return the name Ollama lists `model` under: one without a tag is listed, and run, as `:latest`."""
    return model if ":" in model.rsplit("/", 1)[-1] else f"{model}:latest"


def check_ollama(base_url: str, model: str) -> None:
    """Raise `NotReadyError` unless Ollama answers at `base_url` and lists `model`."""
    try:
        with httpx2.Client(timeout=5.0, trust_env=False) as client:
            response = client.get(f"{base_url.rstrip('/')}/models")
    except httpx2.HTTPError:
        msg = (
            f"Ollama does not answer at {base_url}. Start it (`ollama serve`) and pull the model "
            f"(`ollama pull {model}`); see docs/how-to/run-the-llm.md."
        )
        raise NotReadyError(msg) from None
    try:
        names = {item["id"] for item in response.json()["data"]}
    except ValueError, KeyError, TypeError:
        return  # an answer that does not list models: the first extraction will say what is wrong
    if not {model, full_name(model)} & names:
        msg = (
            f"Ollama is running but `{model}` is not pulled. Run `ollama pull {model}`; see docs/how-to/run-the-llm.md."
        )
        raise NotReadyError(msg)


def describe_model(base_url: str, model: str) -> dict[str, str]:
    """Return what Ollama's own API says about the loaded model, for the record of a run.

    The digest and the context size are not in the `/v1` API. Ask after the run: the context size that counts is that
    of the loaded model. What another server, or a later version, does not give is left out.
    """
    root = base_url.rstrip("/").removesuffix("/v1")
    found: dict[str, str] = {}
    try:
        with httpx2.Client(timeout=5.0, trust_env=False) as client:
            tags, loaded, version = (client.get(f"{root}/api/{path}").json() for path in ("tags", "ps", "version"))
        pulled = {item["name"]: item for item in tags["models"]}
        if (item := pulled.get(full_name(model))) is not None:
            found["Digest"] = item["digest"]
            if base := item["details"].get("parent_model"):
                found["Base model"] = f"`{base}`"
                if full_name(base) in pulled:
                    found["Base digest"] = pulled[full_name(base)]["digest"]
            found["Quantization"] = item["details"]["quantization_level"]
        for item in loaded["models"]:
            if item["name"] == full_name(model):
                found["Context size"] = f"{item['context_length']} tokens"
        found["Ollama"] = version["version"]
    except httpx2.HTTPError, ValueError, KeyError, TypeError, AttributeError:
        return found
    return found


def results_json(report: Report, *, model: str, date: str, setup: dict[str, str]) -> str:
    """Return every value of the run as JSON, so that a table can be made again without running the model."""
    documents: dict[str, dict[str, Any]] = {}
    for r in report.results:
        entry = documents.setdefault(
            r.document, {"template": r.template, "kind": r.kind, "cause": report.causes.get(r.document), "fields": {}}
        )
        entry["fields"][r.field] = {"expected": r.expected, "actual": r.actual, "correct": r.correct}
    content = {"date": date, "model": model, "prompt": PROMPT_VERSION, "setup": setup, "documents": documents}
    return json.dumps(content, ensure_ascii=False, indent=2) + "\n"


def docling_text_source(settings: Settings) -> TextSource:
    """Load the real document model, or raise `NotReadyError` with what to do."""
    from formlens.parsing.docling_parser import build_docling_parser  # heavy: only when used

    try:
        parser = build_docling_parser(settings)
    except ModelUnavailable:
        msg = "The document model is not downloaded. Run `make download-models`, then `make evaluate` again."
        raise NotReadyError(msg) from None
    service = DocumentService(parser, ParseSlots(1), max_upload_mb=settings.max_upload_mb)
    return ParsingTextSource(service, max_upload_mb=settings.max_upload_mb)


def main(
    argv: Sequence[str] | None = None,
    *,
    settings: Settings | None = None,
    text_source: TextSource | None = None,
    extractor: FieldExtractor | None = None,
    cache_dir: Path = CACHE_DIR,
) -> int:
    """Run the evaluation; return the exit status (0 done, 2 something is missing)."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    size = parser.add_mutually_exclusive_group()
    size.add_argument("--limit", type=_positive, default=None, help="only the first N documents")
    size.add_argument(
        "--per-template", type=_positive, default=None, help="only the first N documents of each template"
    )
    parser.add_argument("--refresh-text", action="store_true", help="parse again instead of reading the cache")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="where to write the Markdown section")
    args = parser.parse_args(argv)
    settings = settings or Settings()
    documents = select(generate(), limit=args.limit, per_template=args.per_template)
    owned: OllamaFieldExtractor | None = None
    try:
        if extractor is None:
            check_ollama(settings.llm_base_url, settings.llm_model)
            owned = extractor = OllamaFieldExtractor(
                base_url=settings.llm_base_url, model=settings.llm_model, timeout_seconds=settings.llm_timeout_seconds
            )
        text_of = _text_reader(documents, text_source, settings, cache_dir, refresh=args.refresh_text)
        report = evaluate(documents, text_of, extractor)
        setup = {} if owned is None else describe_model(settings.llm_base_url, settings.llm_model)
    except NotReadyError as error:
        sys.stderr.write(f"evaluate: {error}\n")
        return EXIT_NOT_READY
    finally:
        if owned is not None:
            owned.close()
    print(render_table(report))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    date = datetime.now(UTC).date().isoformat()
    raw = args.output.with_suffix(".json")
    raw.write_text(results_json(report, model=settings.llm_model, date=date, setup=setup), encoding="utf-8")
    section = render_markdown(
        report,
        model=settings.llm_model,
        prompt_version=PROMPT_VERSION,
        date=date,
        digest=setup.pop("Digest", "not recorded"),
        setup=setup,
    )
    title = f"# Golden set, {date}, `{settings.llm_model}`"
    args.output.write_text(f"{title}\n\n{section}\n{render_errors(report, ERRORS_SHOWN)}", encoding="utf-8")
    print(f"\nReport written to {args.output}, every value to {raw}")
    return 0


def _positive(value: str) -> int:
    number = int(value)
    if number < 1:
        msg = "must be at least 1"
        raise argparse.ArgumentTypeError(msg)
    return number


def _text_reader(
    documents: Sequence[GoldenDocument],
    source: TextSource | None,
    settings: Settings,
    cache_dir: Path,
    *,
    refresh: bool,
) -> Callable[[GoldenDocument], str]:
    """Return the text reader; the document model is loaded only if some text is not cached yet."""
    if source is not None:
        return cached_text(source, cache_dir, refresh=refresh)
    if not refresh and all(_is_cached(document, cache_dir) for document in documents):
        return cached_text(_NoSource(), cache_dir, refresh=False)
    return cached_text(docling_text_source(settings), cache_dir, refresh=refresh)


def _is_cached(document: GoldenDocument, cache_dir: Path) -> bool:
    digest = hashlib.sha256(document.content).hexdigest()[:16]
    return (cache_dir / f"{document.id}-{digest}.txt").exists()


class _NoSource:
    """Stands in for the document model when every text is cached; asked for text, it says that is a bug."""

    def check(self, content: bytes) -> None:  # pragma: no cover - never called
        raise AssertionError

    def extract_text(self, content: bytes) -> str:  # pragma: no cover - never called
        raise AssertionError


if __name__ == "__main__":
    raise SystemExit(main())
