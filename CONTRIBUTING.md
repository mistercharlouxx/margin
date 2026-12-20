# Contributing to Margin

## Development

1. Fork and clone the repository.
2. Load `extension/` as an unpacked extension in Chrome developer mode.
3. Create a focused branch and reproduce the issue using a local lesson where possible.
4. Install test dependencies with `python -m pip install playwright` and `python -m playwright install chromium --no-shell`.
5. Run the relevant tests documented in the [README](README.md). Set `CHROMIUM_PATH` to the installed Chromium executable for offline regression scripts.
6. Open a pull request describing the change, test results and any limitations.

Keep changes focused. Do not commit credentials, private conversations, generated browser profiles or unrelated binaries. Preserve third-party license notices. If extension source changes, rebuild the matching release ZIP before running the installation test.
