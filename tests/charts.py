"""Offline regression for equation images and live regression plots.

Run with Chrome for Testing against extension/ or an extracted release directory.
No chat is submitted. The chat page and both charts are generated locally.
"""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import unquote

from playwright.sync_api import expect, sync_playwright

from outputs import SOURCE


LESSON = Path(__file__).with_name("lesson.html")
URL = "https://chatgpt.com/c/moon"

# Deliberately put the charts a long way below the reader's current position.
# The plot has real pointer listeners bound to the original SVG, so a replica
# or an image that merely looks interactive cannot pass the drag test.
CHARTS = r"""theme => {
    document.documentElement.dataset.theme = theme;
    const dark = theme === "dark", ink = dark ? "#eaeaea" : "#182032";
    document.body.style.background = dark ? "#131313" : "#fff";
    document.body.style.color = ink;
    appendTurn("user").textContent = "What does the slope tell us?";
    const answer = appendTurn("assistant");
    answer.innerHTML = String.raw`
      <h2>Slope and intercept</h2>
      <p>Consider the equation <span data-latex="\hat{y}=2x+5">ŷ = 2x + 5</span>.</p>
      <img id="line" width="720" height="360" style="width:100%;height:auto">
      <p>The slope is 2. The intercept is 5.</p>
      <div id="lab">
        <p id="estimate"></p><button id="toggleFit">Fit</button> <button>Focus</button>
        <p>Drag a point to refit the line.</p>
        <svg id="scatter" width="640" height="320" viewBox="0 0 640 320"
             style="width:100%;height:auto;touch-action:none" role="img">
          <path d="M56 16 V276 H608" stroke="currentColor" fill="none"/>
          <g id="axes" fill="currentColor" text-anchor="middle" font-size="14">
            <text x="332" y="316">Predictor</text>
            <text transform="translate(15 146) rotate(-90)">Response</text>
          </g>
          <line x1="56" x2="606" id="fit" stroke="#3677fa" stroke-width="4"/>
          <g id="points" fill="#ff851a"></g>
        </svg>
      </div>
      <p>This is the line of best fit.</p>`;

    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = document.body.style.backgroundColor;
    ctx.fillRect(0, 0, 720, 360);
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.font = "18px system-ui";
    ctx.stroke(new Path2D("M40 20 V320 H700"));
    for (let i = 0; i <= 10; i += 2) ctx.fillText(i, 36 + i * 64, 345);
    for (let i = 0; i <= 25; i += 5) ctx.fillText(i, 8, 326 - i * 11);
    ctx.strokeStyle = "#3677fa";
    ctx.lineWidth = 5;
    ctx.stroke(new Path2D("M40 265 L680 45"));
    window.loadLine = () => {
        const image = answer.querySelector("#line");
        image.src = canvas.toDataURL();
        return image.decode();
    };

    const svg = answer.querySelector("#scatter");
    const fit = svg.querySelector("#fit");
    answer.querySelector("#toggleFit").onclick = () => {
        fit.style.visibility = fit.style.visibility === "hidden" ? "visible" : "hidden";
    };
    const values = [6.74, 8.19, 8.13, 5.31, 6.49, 4.12, 5.21, 5.42, 2.60, 2.98];
    for (let i = 2; i <= 10; i += 2) {
        svg.querySelector("#axes").insertAdjacentHTML("beforeend",
            `<text x="${56+50*i}" y="295">${i}</text><text x="36" y="${281-26*i}">${i}</text>`);
    }
    function refit() {
        const mean = values.reduce((a,b) => a+b) / values.length;
        const m = values.reduce((s,y,i) => s + (i-4.5)*y, 0) / 82.5;
        const b = mean - m*5.5;
        const r2 = 82.5*m*m / values.reduce((s,y) => s + (y-mean)**2, 0);
        fit.setAttribute("y1", 276 - 26*b);
        fit.setAttribute("y2", 276 - 26*(b+11*m));
        const equation = `ŷ = ${b.toFixed(2)} − ${(-m).toFixed(2)}x`;
        answer.querySelector("#estimate").textContent =
            `${equation} · Estimated intercept · R-squared = ${r2.toFixed(2)}`;
        svg.setAttribute("aria-label", `Interactive scatterplot of Response versus Predictor with 10 draggable observed points and the least-squares fit ${equation}. R squared is ${r2.toFixed(2)}. The fit estimates an intercept. The current focus is observed data. Drag an observed point to refit the line.`);
    }
    values.forEach((v, i) => {
        const dot = document.createElementNS(svg.namespaceURI, "circle");
        dot.setAttribute("cx", 106 + i*50);
        dot.setAttribute("cy", 276 - 26*v);
        dot.setAttribute("r", 8);
        dot.onpointerdown = e => dot.setPointerCapture(e.pointerId);
        dot.onpointermove = e => {
            if (!dot.hasPointerCapture(e.pointerId)) return;
            const y = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()).y;
            values[i] = (276-y)/26;
            dot.setAttribute("cy", y);
            refit();
        };
        svg.querySelector("#points").append(dot);
    });
    refit();
    scroller.scrollTop = 500;
}"""

# A full-sized but blank thumbnail is also a regression. Check rendered pixels,
# including the blue line on both charts and the orange points on the second.
PIXELS = """async image => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, 480, 240);
    const data = ctx.getImageData(0, 0, 480, 240).data;
    let blue = 0, orange = 0, rows = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i+2] - data[i] > 100) blue++;
        if (data[i] - data[i+2] > 100) {
            orange++;
            rows += Math.floor(i / (4 * canvas.width));
        }
    }
    return {blue, orange, meanRow: orange && rows / orange};
}"""


def center(element):
    expect(element).to_be_in_viewport()
    box = element.bounding_box()
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2


def check_charts(page, theme, late):
    page.goto(URL)
    ui = page.locator("margin-study")
    expect(ui).to_have_count(1)
    page.evaluate(CHARTS, theme)
    if not late:
        page.evaluate("loadLine()")
    page.keyboard.press("Alt+Shift+m")
    expect(ui).to_have_attribute("data-theme", theme)
    answer = ui.locator(".answer")
    expect(answer).to_contain_text("Slope and intercept")
    expect(answer).to_contain_text("8.49 − 0.54x")
    expect(answer).to_contain_text("R-squared = 0.72")
    expect(answer).to_contain_text("line of best fit")
    expect(answer.locator(".equation math")).to_have_count(1)
    if late:
        page.evaluate("loadLine()")
    plots = answer.locator(".plotPreview")
    buttons = answer.locator(".plotExpand")
    expect(plots).to_have_count(2)
    expect(buttons).to_have_count(2)
    for phrase in ("in the main conversation", "10 draggable observed points", "2 · 2 · 4"):
        assert phrase not in answer.inner_text(), phrase
    for i in range(2):
        image = plots.nth(i)
        expect(image).to_be_visible()
        assert image.bounding_box()["width"] >= 0.9 * answer.bounding_box()["width"]
        pixels = image.evaluate(PIXELS)
        assert pixels["blue"] > 200, pixels
        assert (pixels["orange"] > 200) == bool(i), pixels

    reading = page.evaluate("scroller.scrollTop")
    assert reading > 0
    viewer = ui.locator("#plotViewer")
    buttons.first.press("Enter")
    expect(viewer).to_be_visible()
    enlarged = viewer.locator("#plotStage > :is(img,canvas)")
    expect(enlarged).to_be_visible()
    width = enlarged.bounding_box()["width"]
    assert width > plots.first.bounding_box()["width"]
    ui.locator("#plotZoom").click()
    assert enlarged.bounding_box()["width"] > width
    page.keyboard.press("Escape")
    expect(viewer).to_be_hidden()
    assert page.evaluate("scroller.scrollTop") == reading

    buttons.last.click()
    expect(viewer).to_be_visible()
    before = plots.last.evaluate(PIXELS)
    ui.locator("#plotLive").click()
    assert page.evaluate("scroller.scrollTop") == reading
    # Use the actual pointer coordinates. Playwright's locator click can
    # auto-scroll the original lesson underneath a top-layer popover.
    toggle = page.locator("#toggleFit")
    page.mouse.click(*center(toggle))
    expect(page.locator("#fit")).to_be_hidden()
    page.mouse.click(*center(toggle))
    expect(page.locator("#fit")).to_be_visible()
    dot = page.locator("#scatter circle").first
    x, y = center(dot)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y + 50, steps=8)
    page.mouse.up()
    expect(page.locator("#estimate")).not_to_contain_text("0.54x")
    ui.locator("#plotClose").click()
    expect(viewer).to_be_hidden()
    expect(page.locator("main #lab #scatter")).to_have_count(1)
    expect(page.locator("#lab")).not_to_have_attribute("popover", "manual")
    expect(answer).to_contain_text(page.locator("#estimate").inner_text())
    assert plots.last.evaluate(PIXELS)["meanRow"] > before["meanRow"]
    page.wait_for_function("y => scroller.scrollTop === y", arg=reading)

    buttons.last.click()
    expect(viewer).to_be_visible()
    if late:
        ui.locator("#plotLive").click()
        expect(dot).to_be_in_viewport()
    assert page.evaluate("sent.length") == 0
    page.evaluate("switchLesson('tides')")
    expect(viewer).to_be_hidden()
    expect(enlarged).to_have_count(0)
    expect(ui.locator("#panel")).to_be_hidden()
    expect(ui.locator(".plotPreview")).to_have_count(0)
    expect(ui.locator("#panel")).not_to_contain_text("Slope and intercept")
    page.keyboard.press("Alt+Shift+m")
    expect(answer).to_contain_text("Reading the tides")
    expect(ui.locator(".plotPreview")).to_have_count(0)
    expect(page.locator("#scatter")).to_have_count(0)
    assert page.evaluate("sent.length") == 0


def check_native_visualization(page):
    page.goto(URL)
    expect(page.locator("margin-study")).to_have_count(1)
    page.evaluate("""() => {
        appendTurn("user").textContent = "Plot the response.";
        const answer = appendTurn("assistant");
        answer.innerHTML = `<p>Inspect the response variable.</p><section>
          <button aria-label="Show visualization"><span class="katex"><math><mi>Y</mi></math></span></button>
          <span aria-hidden="true"><iframe title="Interactive content" aria-hidden="true"></iframe></span>
        </section>`;
        const dialog = document.createElement("dialog");
        dialog.id = "nativeVisualization";
        dialog.innerHTML = "<button>Close</button>";
        document.body.append(dialog);
        answer.querySelector("button").onclick = () => {
            scroller.scrollTop = scroller.scrollHeight;
            dialog.showModal();
        };
        dialog.querySelector("button").onclick = () => dialog.close();
        scroller.scrollTop = 500;
    }""")
    page.keyboard.press("Alt+Shift+m")
    button = page.locator("margin-study .answer .plotNative")
    expect(button).to_have_count(1)
    expect(button.locator("math")).to_have_text("Y")
    reading = page.evaluate("scroller.scrollTop")
    assert reading > 0
    button.click()
    dialog = page.locator("body > dialog#nativeVisualization")
    expect(dialog).to_be_visible()
    page.wait_for_function("y => scroller.scrollTop === y", arg=reading)
    dialog.get_by_role("button", name="Close").click()
    expect(dialog).to_be_hidden()
    expect(page).to_have_url(URL)
    assert page.evaluate("scroller.scrollTop") == reading
    assert page.evaluate("sent.length") == 0


def check_streamed_plot(page):
    """Keep the same accessible name while new data arrives."""
    page.goto(URL)
    ui = page.locator("margin-study")
    expect(ui).to_have_count(1)
    page.evaluate("""() => {
        appendTurn("user").textContent = "Plot a new point.";
        appendTurn("assistant").innerHTML = `<p>New measurement</p>
          <svg width="320" height="160" aria-label="Observations" id="series">
            <path d="M10 10 V150 H310" fill="none" stroke="blue"/>
            <foreignObject><p>NOT_PART_OF_GRAPH</p></foreignObject>
          </svg>`;
    }""")
    page.keyboard.press("Alt+Shift+m")
    plot = ui.locator(".answer .plotPreview")
    expect(plot).to_be_visible()
    before = plot.get_attribute("src")
    page.evaluate("""() => document.querySelector("#series").insertAdjacentHTML(
        "beforeend", '<circle cx="60" cy="105" r="10" fill="orange" onclick="alert(1)"/>')""")
    expect(plot).not_to_have_attribute("src", before)
    rendered = unquote(plot.get_attribute("src"))
    assert "<circle" in rendered
    for label in ("onclick", "alert(", "foreignObject", "NOT_PART_OF_GRAPH"):
        assert label not in rendered
    expect(ui.locator(".answer svg,.answer iframe,.answer [onclick]")).to_have_count(0)
    expect(ui.locator(".answer")).to_contain_text("New measurement")


def run(ctx):
    unexpected, errors, popups = [], [], []

    def offline(route):
        if route.request.url == URL and route.request.resource_type == "document":
            route.fulfill(path=LESSON, content_type="text/html")
        else:
            unexpected.append(route.request.url)
            route.abort()

    ctx.route("**/*", offline)
    page = ctx.pages[0]
    page.set_default_timeout(5000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    ctx.on("page", lambda p: popups.append(p.url))
    check_native_visualization(page)
    print("PASS native visualization", flush=True)
    check_streamed_plot(page)
    print("PASS streamed plot and resource isolation", flush=True)
    for theme, late in (("light", False), ("dark", True)):
        check_charts(page, theme, late)
        assert not unexpected, unexpected
        assert not errors, errors
        assert not popups, popups
        print("PASS charts", theme, "late load" if late else "preloaded", flush=True)


if __name__ == "__main__":
    ext = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else SOURCE
    with TemporaryDirectory() as profile, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            profile, channel="chromium", headless=True,
            args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}"],
            viewport={"width": 1366, "height": 768}, device_scale_factor=2,
        )
        try:
            run(ctx)
        finally:
            ctx.close()
