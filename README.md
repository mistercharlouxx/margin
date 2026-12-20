<div align="center">

# Margin

**Study in ChatGPT without losing your place.**

A Chrome extension that brings contextual follow-up questions, read-aloud and interactive learning into a dedicated sidebar.

[Download v2.6.1](https://github.com/mistercharlouxx/margin/raw/main/Margin-2.6.1.zip) · [Installation](#installation) · [Features](#features) · [Report an issue](https://github.com/mistercharlouxx/margin/issues)

![Version](https://img.shields.io/badge/version-2.6.1-24292f)
![Platform](https://img.shields.io/badge/platform-Chrome-4285F4)
![API key](https://img.shields.io/badge/API%20key-not%20required-24292f)

</div>

![Margin demonstration](assets/demo.gif)

*Demonstration using a local sample lesson.*

## Features

| Feature | What it does |
| --- | --- |
| Contextual questions | Highlight a passage and ask a follow-up without losing your reading position. |
| Streaming sidebar | Read replies as they arrive, with formatted equations, tables, lists and code. |
| Interactive graphs | Enlarge charts, zoom in and open supported native ChatGPT visualizations. |
| Read-aloud | Listen to a lesson, selection, reply or loaded conversation. |
| Voice input | Dictate a question and review the transcript before sending. |
| Flexible layout | Resize, dock or float the sidebar. |

## Installation

**Updating from an older version?** Extract the ZIP to a fresh folder. Disable the old copy before you load 2.6.1 so two versions cannot run together.

1. Download and extract [Margin 2.6.1](https://github.com/mistercharlouxx/margin/raw/main/Margin-2.6.1.zip).
2. Open `chrome://extensions` and enable **Developer mode**.
3. Disable any older copy of Margin. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Refresh each open ChatGPT tab. Click the Margin icon, press **Option + Shift + M** on Mac, or use **Alt + Shift + M** on Windows and Linux.

To install from source, load the [extension](extension/) folder. See the [installation and shortcuts guide](extension/INSTALL.txt) for more details.

## Usage

- **Open on the latest reply.** Margin automatically shows the latest answer when you open the sidebar. Tables, equations, lists, and code keep their structure. You can scroll wide tables and code blocks sideways.
- **Ask about a passage.** Highlight text and choose **Ask Margin**, or press **Alt + Shift + A**. Review the question before sending.
- **Keep reading while ChatGPT answers.** The reply streams into Margin. Use **Jump to passage** whenever you want to return to the original highlight.
- **Listen.** Read the full lesson, selected passage, latest reply, or loaded conversation aloud. Pause, resume, and stop from the sidebar.
- **Dictate and review.** Hold the microphone to dictate. You can edit the transcript before sending.
- **Arrange the workspace.** Resize the sidebar, dock it to either side or the bottom, or float it over the page.

## Latest version — 2.6.1

- **Full-width graphs.** Click a graph or press Enter to enlarge it. Use **2×** to read small labels. Press Esc to return to your place.
- **Scatterplots.** Margin draws a local preview using the chart's original lines, points, and labels. The chart description stays available to read aloud. Choose **Open live chart** in the enlarged view to use the original widget when available. Moving a point changes the original chart, too.
- **ChatGPT visualizations.** For a collapsed visualization, **Open visualization** launches ChatGPT’s own viewer in the same tab. No data points are inferred from a formula or description.
- **Fallbacks.** If the chart is too complex, the original is gone, or Chrome restricts access, you may get a static preview or a description. Open the chart in the main conversation for unsupported controls. Margin does not load external chart scripts or read embedded frames.

## How it works and privacy

Margin uses the ChatGPT composer and the model selected in your current tab. Questions sent through Margin appear in that conversation. The extension requires no separate API key.

Chrome provides speech synthesis and dictation. Dictation may send audio to Chrome’s speech recognition service. Read-aloud covers the text currently available on the page. Sidebar position and size are saved locally.

Margin uses [Temml 0.14.1](https://github.com/ronkok/Temml) locally to display TeX formulas. [MIT license](extension/vendor/temml.LICENSE).

Margin depends on ChatGPT’s page structure. If a response is slow, **Show latest reply** checks for the answer to that question again. It waits when it cannot identify a match and never resends the prompt.

Margin is an independent extension and is not affiliated with OpenAI.

## Repository structure

```text
assets/       Demo media
extension/    Chrome extension source
tests/        Offline browser and regression tests
```

## Development and testing

Install Playwright with `python -m pip install playwright` and download Chrome for Testing with `python -m playwright install chromium --no-shell`. Run `python tests/install.py` to check the release ZIP against the source, load it in a fresh browser profile, and verify the extension starts and answers a question on an offline lesson.

For the 28 additional rendering and conversation checks, run `python tests/outputs.py` from the repository root. Set `CHROMIUM_PATH` to your Chromium executable if needed. The suite uses a local lesson, simulated speech, and the content scripts listed in the extension manifest.

Additional offline tests run individually from the repository root.

| Command | Coverage |
| --- | --- |
| `python tests/charts.py` | Line images, delayed loading, SVG scatterplots, 2× zoom, native visualizations, dragging and reading position |
| `python tests/latest.py` | Multi-turn replies, two tables, unmarked questions, recovery, pending replies, chat and tab isolation |
| `python tests/laptop.py` | Chrome for Testing at 2× scaling with Mac keyboard settings, resize, context-menu messages, panel visibility and remounts |
| `python tests/media.py` | Diagrams, grid cells, local thumbnails, media descriptions and safe math |
| `python tests/latency.py` | Input to next frame on a 100-question lesson, including a streaming reply. Run separately from the other tests. |

## Feedback

Report reproducible bugs or feature requests through [GitHub Issues](https://github.com/mistercharlouxx/margin/issues). Include your Chrome version, Margin version and steps to reproduce the issue. Remove personal conversation content from screenshots or logs before sharing.
