# Run the language model

The extraction reads the fields of a form with a language model on the same machine. The service talks to it
through Ollama's OpenAI-compatible endpoint; nothing is sent anywhere else, and `LLM_BASE_URL` is refused unless
it names this machine or its private network.

First run against a real Ollama on 2027-01-01 (0.40.17, macOS, Apple M1 Pro). It accepted every request field the
adapter sends: `response_format` with `json_schema`, `reasoning_effort: "none"`, `seed`, `temperature: 0` and
`stream: false`. It also applied them: the answer kept to the schema, its `enum` and its `pattern` when the prompt asked
for something else, and there was no reasoning. If another version refuses one, the adapter answers `llm_unavailable` (a 4xx) or `invalid_output`
(an answer that does not fit the schema); the service log has the HTTP status as `http_status` or the cause as
`cause_type`, never the text.

## 1. Install Ollama and pull the model

Install Ollama from <https://ollama.com>, start it (`ollama serve`, or the desktop app), then:

```bash
ollama pull qwen3:8b
ollama list               # name, short digest, size
```

`ollama list` shows the first 12 characters of the digest; `/api/tags` has all of it. The digest of the default model
is recorded in [licenses](../licenses.md).

`LLM_MODEL` (default `qwen3:8b`) names the model; `LLM_BASE_URL` (default `http://localhost:11434/v1`) the
endpoint. Anything else is a setting change, not a code change.

## 2. Check that it answers

```bash
make evaluate
```

It checks first that Ollama answers at `LLM_BASE_URL` and lists `LLM_MODEL`, and stops with what to do when it does
not. It also needs the document model (`make download-models`). The full run reads 48 synthetic documents, one at a
time. For a quick check take a few of each template; `--limit 10` takes the first ten, which are all consent forms:

```bash
uv run python -m tests.golden.evaluate --per-template 3
```

`.golden/report.md` has the setup, the results per template, file type and field, and ten errors with the text the model
was given; `.golden/report.json` has every value.

The baseline in [evaluations](../evaluations/) was measured with the model of [The context size](#the-context-size), not
with plain `make evaluate`, whose context depends on the machine. To repeat it and keep the run:

```bash
ollama create qwen3-8b-formlens -f Modelfile
LLM_MODEL=qwen3-8b-formlens uv run python -m tests.golden.evaluate --output docs/evaluations/<date>-<model>.md
```

Then commit both files and update the table in the README's Accuracy section.

`make test-models` runs the `slow` tests, which include one extraction through the real document model and the
real Ollama.

## 3. Run the service

```bash
make migrate
make run
```

An extraction submitted while Ollama is down is retried once (`JOB_MAX_ATTEMPTS`) and then fails with
`llm_unavailable`.

## In Docker

Ollama runs on the host, not in the container. `compose.yaml` and `make docker-run` set
`LLM_BASE_URL=http://host.docker.internal:11434/v1` and map `host.docker.internal` to the host gateway, which Docker
Desktop already knows and Linux needs. Ollama must listen on an address the container can reach (on Linux that is
usually not the default loopback; check `OLLAMA_HOST`). This was **not run**.

## The context size

Ollama's `/v1` endpoint does not take a context size. Without one, Ollama uses `OLLAMA_CONTEXT_LENGTH` or a default that
depends on the memory of the machine. The [`Modelfile`](../../Modelfile) fixes it:

```bash
ollama create qwen3-8b-formlens -f Modelfile
LLM_MODEL=qwen3-8b-formlens make run
ollama ps                 # CONTEXT shows the size of the loaded model
```

`num_ctx` is 24576 because of `LLM_MAX_INPUT_CHARS` (default 20000; a longer text is refused as `document_too_long`).
Measured with `qwen3:8b`, 20000 characters are about 10400 tokens of form text, 18300 of a table of amounts and 20000
of digits only, one token each; the rest is for the instruction and the answer. Change both together.

The longest dense text fits but is slow: in one measurement on an Apple M1 Pro, 20000 characters of digits (20208 tokens)
took 134 s, over the default `LLM_TIMEOUT_SECONDS` of 120. The time varies with the load of the machine; when long
documents end in `llm_unavailable` with the cause `timeout`, raise the timeout or lower `LLM_MAX_INPUT_CHARS`.

## Choosing another model

The golden set decides. Change `LLM_MODEL`, run `make evaluate`, compare the numbers. The parsed texts are cached
in `.golden/`, so the document model does not run again. A new default must also be written in
[licenses](../licenses.md) (a test checks that the page names it), with its licence read by a person.
