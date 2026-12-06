# 0009 — Python environment: a uv project with a lockfile

- **Status:** Accepted
- **Date:** 2026-12-06
- **Related:** RUN-03 (unpinned Python environment), ARCH-04 / ADR-0003 (future ML service), P0.4

## Context
The scripts in `AI/` (`predict_v2.py`, `transcribe.py`, the training scripts) had no dependency manifest. The README said `pip install scikit-learn pandas joblib openai-whisper`, with no versions, so every install could differ (RUN-03). Facts checked on 2026-12-06:

- `budget_model_v2.pkl` was pickled by **scikit-learn 1.6.1** with **NumPy 2.x**: every estimator in it carries `_sklearn_version = "1.6.1"`, and it references `numpy._core`, a module path that exists only from NumPy 2.0.
- A pickle is tied to the scikit-learn version that wrote it. The latest release, 1.9.1, can't load this one at all (`No module named '_loss'`). 1.7.2 loads it, but only with an `InconsistentVersionWarning` ("might lead to breaking code or invalid results").
- scikit-learn 1.6.1 publishes wheels for Python 3.9–3.13 only. This machine's `python3` is 3.14.
- `openai-whisper` pulls in PyTorch. On Linux x86_64 it also requires `triton`, a 286 MB GPU compiler that it imports only for CUDA tensors (`whisper/timing.py`).
- The dev machine has `uv`, but no `pip` or `ensurepip`.
- Phase 4 turns `AI/` into a FastAPI service (ADR-0003), and the demo has to fit a free hosting tier, so image size matters.

## Options considered
1. **Hand-pinned `requirements.txt`**: plain pip installs it. Cons: transitive dependencies (SciPy, threadpoolctl…) stay unpinned; no Python-version management; the voice and test extras need separate files; and this machine has no pip.
2. **Compiled requirements (`requirements.in` → `requirements.txt` with hashes)**, via pip-tools or `uv pip compile`: fully pinned and pip-compatible. Cons: one input/output pair per set (core, voice, dev), so six files, each compiled for a specific Python version and platform; no Python-version management.
3. **A uv project (`pyproject.toml` + `uv.lock`)**: one manifest; one universal lockfile with hashes for every platform; extras and dependency groups; uv installs the pinned Python itself; a per-package index for CPU-only PyTorch; `exclude-dependencies` for triton. Cons: contributors need uv (a single binary, also installable with `pip install uv`). `uv export --format requirements-txt` produces a pip file if a tool ever needs one.
4. **Poetry or conda**: Poetry doesn't install Python versions and has no per-package index pinning as simple as uv's. conda brings a second package ecosystem into the images. Neither does anything here that option 3 doesn't.

## Decision
`AI/` is a uv project (`package = false`: scripts, not an installable package).

- **Python 3.12** (`.python-version`; `requires-python = "==3.12.*"`). 3.13 would also work. 3.12 has the widest wheel coverage across the ML stack, an official `python:3.12-slim` image, and security fixes until October 2028.
- **`scikit-learn==1.6.1`**, pinned exactly because the model artifact depends on it. Change it only together with a retrained, re-evaluated model. NumPy is constrained to 2.x and pandas to `<3` (scikit-learn 1.6.1 predates pandas 3). `uv.lock` pins the rest.
- **`voice` extra** (`uv sync --extra voice`): openai-whisper, with torch from the CPU-only PyTorch index (`explicit = true`, so only torch comes from there). `triton` is excluded.
- **`dev` group**: pytest (`uv run pytest`).
- `predict_v2.py` turns `InconsistentVersionWarning` into an error, so a mismatched scikit-learn fails with a logged error instead of silently predicting.

## Consequences
- Setup: `cd AI && uv sync` (add `--extra voice` for Whisper), then set `PYTHON_BIN` in `Backend/.env` to the absolute path of `AI/.venv/bin/python`.
- Verified 2026-12-06: with the locked environment (NumPy 2.5.5, SciPy 1.18.1), the committed model reproduces its documented test metrics exactly (MAE 90.98, R² 0.94 on the 2025 split). ML-01 still questions what those metrics mean, but they are now reproducible. A CPU transcription with Whisper `base` ran without triton.
- Size on Linux: the core environment is 256 MB; with the voice extra it is 1.3 GB, almost all of it PyTorch. That supports keeping voice optional in the free-tier demo.
- `ffmpeg` is a system binary, outside uv's reach. Developers install it themselves, and the Docker image (P0.6) installs it with the OS package manager.
- Upgrades go through `uv lock --upgrade-package <name>`. The lockfile diff shows every transitive change.
- Unpickling executes code. `predict_v2.py` loads only the committed artifact from a fixed path. A safer persistence format is a question for the ML service (ADR-0003).
- When `AI/` becomes `services/ml` in Phase 4, `pyproject.toml` and `uv.lock` move with it.
