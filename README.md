# Margin

A Chrome extension for studying in ChatGPT. Highlight a passage, ask a follow-up, and read the answer in a sidebar while the lesson stays in view.

![Margin demo showing a highlighted lesson, a follow-up reply in the sidebar, and the Listen menu](assets/demo.gif)

*The demo runs the extension against a local sample lesson.*

## Install in Chrome

If Chrome rejected `vendor/temml.min.js` in 2.5, extract 2.5.1 into a fresh folder and load that folder. Clicking Retry on the original download will keep using the old files.

1. Download and extract [Margin 2.5.1](https://github.com/mistercharlouxx/margin/raw/main/Margin-2.5.1.zip).
2. Open `chrome://extensions` and enable **Developer mode**.
3. Disable any older copy of Margin. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Refresh your ChatGPT tab and press **Alt + Shift + M** or click the Margin toolbar icon.

To install from source, load the [extension](extension/) folder. See the [installation and shortcuts guide](extension/INSTALL.txt) for more details.

## Study in the same tab

- **Open on the latest reply.** Margin automatically shows the latest answer when you open the sidebar. Tables, equations, lists, and code keep their structure. You can scroll wide tables and code blocks sideways.
- **Ask about a passage.** Highlight text and choose **Ask Margin**, or press **Alt + Shift + A**. Review the question before sending.
- **Keep reading while ChatGPT answers.** The reply streams into Margin. Use **Jump to passage** whenever you want to return to the original highlight.
- **Listen.** Read the full lesson, selected passage, latest reply, or loaded conversation aloud. Pause, resume, and stop from the sidebar.
- **Dictate and review.** Hold the microphone to dictate. You can edit the transcript before sending.
- **Arrange the workspace.** Resize the sidebar, dock it to either side or the bottom, or float it over the page.

## Browser tests

Install Playwright with `python -m pip install playwright` and download Chrome for Testing with `python -m playwright install chromium --no-shell`. Run `python tests/install.py` to check the release ZIP against the source, load it in a fresh browser profile, and verify the extension starts and answers a question on an offline lesson.

For the 28 additional rendering and conversation checks, run `python tests/outputs.py` from the repository root. Set `CHROMIUM_PATH` to your Chromium executable if needed. The suite uses a local lesson, simulated speech, and the content scripts listed in the extension manifest.

## How it works

Margin uses the ChatGPT composer and the model selected in your current tab. Questions sent through Margin appear in that conversation. The extension requires no separate API key.

Chrome provides speech synthesis and dictation. Dictation may send audio to Chrome’s speech recognition service. Read-aloud covers the text currently available on the page. Sidebar position and size are saved locally.

Margin uses [Temml 0.14.1](https://github.com/ronkok/Temml) locally to display TeX formulas. [MIT license](extension/vendor/temml.LICENSE).

Margin depends on ChatGPT’s page structure. If a reply fails to appear, **Show latest reply** can display the latest answer from the chat without resending the question.
