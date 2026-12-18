"""Offline MacBook-sized Chrome tests using the extension's real service worker.

Uses the Mac keyboard path in Chrome for Testing. This does not emulate macOS.
Run with no argument for extension/ or supply the extracted release folder.
"""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from outputs import SOURCE


VIEWPORT = {"width": 1280, "height": 690}
MAC_UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
          "(KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36")
LESSON = Path(__file__).with_name("lesson.html")
TEXT = "Why does the Moon change shape?"
DRAFT = "Explain this on one line."


def lesson(ctx, topic="moon"):
    page = ctx.new_page()
    page.set_default_timeout(3500)
    cdp = ctx.new_cdp_session(page)
    cdp.send("Emulation.setUserAgentOverride", {"userAgent": MAC_UA, "platform": "MacIntel"})
    page.goto("https://chatgpt.com/c/" + topic)
    expect(page.locator("margin-study")).to_have_count(1)
    page.add_style_tag(content="""
        html, body, header, footer, form {background-color:#101010;color:#eee}
        #workspace {color-scheme:dark}
    """)
    assert page.evaluate("navigator.platform") == "MacIntel"
    expect(page.locator("margin-study #ask")).to_have_attribute("title", "Ask about this (⌥+Shift+A)")
    page.bring_to_front()
    return page


def highlight(page):
    page.locator("main h2", has_text=TEXT).evaluate("""element => {
        element.scrollIntoView({block:'center',behavior:'instant'});
        const r = document.createRange();
        r.selectNodeContents(element);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        element.dispatchEvent(new MouseEvent('mouseup', {bubbles:true,button:0}));
    }""")


def ask_via_context(ctx, page):
    # Recreate the same selection message that the worker sends on context-menu click.
    worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
    assert worker.url.endswith("/toolbar.js")
    worker.evaluate("""async text => {
        const [active] = await chrome.tabs.query({active:true, lastFocusedWindow:true});
        await chrome.tabs.sendMessage(active.id,
            {type:'quote', text, path:'/c/moon'}, {frameId:0});
    }""", TEXT)
    expect(page.locator("margin-study #quote")).to_have_text(TEXT, timeout=2200)


def panel_visible(page):
    # Bounding boxes alone miss a covered or transparent extension. Verify both
    # the page and the shadow root hit the controls where the user sees them.
    page.wait_for_function("""() => {
        const hosts = document.querySelectorAll('margin-study');
        if (hosts.length !== 1) return false;
        const host = hosts[0], shadow = host.shadowRoot;
        if (!shadow || !host.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false;
        const panel = shadow.querySelector('#panel');
        if (panel.hidden || !panel.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false;
        const box = panel.getBoundingClientRect();
        if (box.left < -1 || box.right > innerWidth+1 || box.top < -1 ||
            box.bottom > innerHeight+1 || box.width < 300 || box.height < 210) return false;
        return ['#close','#question','#send'].every(id => {
            const item = shadow.querySelector(id);
            const r = item.getBoundingClientRect();
            const x = r.x + r.width/2, y = r.y + r.height/2;
            return r.width > 4 && r.height > 4 && document.elementFromPoint(x,y) === host &&
                item.contains(shadow.elementFromPoint(x,y));
        });
    }""", timeout=2100)
    expect(page.locator("margin-study #quote")).to_have_text(TEXT)


def check_restored_space(page):
    page.wait_for_function("""() => {
        const root = document.documentElement;
        return !root.hasAttribute('data-margin-study') && !root.style.getPropertyValue('--margin-space') &&
            !document.querySelector('[data-margin-fit]') &&
            Math.abs(document.body.getBoundingClientRect().width - root.clientWidth) <= 1;
    }""")


def close_and_scroll(page):
    page.locator("margin-study #close").click()
    expect(page.locator("margin-study #panel")).to_be_hidden()
    check_restored_space(page)
    pos = page.evaluate("scroller.scrollTop")
    page.mouse.move(380, 250)
    page.mouse.wheel(0, 100)
    page.wait_for_function("y => scroller.scrollTop > y + 20", arg=pos)
    expect(page.locator("margin-study #panel")).to_be_hidden()


def normal(ctx, page):
    highlight(page)
    page.locator("margin-study #ask").click()
    panel_visible(page)
    question = page.locator("margin-study #question")
    question.fill(DRAFT)
    for width, height in ((1050, 505), (820, 680), (1440, 815), (1280, 690)):
        page.set_viewport_size({"width": width, "height": height})
        panel_visible(page)
        expect(question).to_have_value(DRAFT)
    other = lesson(ctx, "tides")
    try:
        expect(other.locator("margin-study #panel")).to_be_hidden()
        expect(other.locator("margin-study #question")).to_have_value("")
        assert other.evaluate("!document.documentElement.hasAttribute('data-margin-study')")
        page.bring_to_front()
        panel_visible(page)
        expect(question).to_have_value(DRAFT)
    finally:
        other.close()


def context_quote(ctx, page):
    highlight(page)
    ask_via_context(ctx, page)
    panel_visible(page)


def resize_and_move(ctx, page):
    context_quote(ctx, page)
    dock = page.locator("margin-study #panel")
    handle = page.locator("margin-study #resize")
    original = dock.bounding_box()
    before = page.evaluate("document.body.clientWidth")
    handle.hover()
    page.mouse.down()
    page.mouse.move(original["x"] - 85, 334, steps=14)
    assert dock.bounding_box()["width"] > original["width"] + 75
    assert page.evaluate("document.body.clientWidth") == before
    page.mouse.up()
    assert page.evaluate("document.body.clientWidth") < before - 75
    panel_visible(page)
    handle.dblclick()
    assert abs(dock.bounding_box()["width"] - original["width"]) < 2
    page.locator("margin-study #drag").hover()
    page.mouse.down()
    page.mouse.move(580, 150, steps=10)
    page.mouse.up()
    expect(dock).to_have_attribute("data-dock", "float")
    panel_visible(page)
    page.keyboard.press("Alt+Shift+2")
    expect(dock).to_have_attribute("data-dock", "right")
    panel_visible(page)


def remount(ctx, page):
    page.locator("margin-study").evaluate("host => host.remove()")
    context_quote(ctx, page)
    question = page.locator("margin-study #question")
    question.fill(DRAFT)
    page.locator("margin-study").evaluate("host => host.remove()")
    panel_visible(page)
    expect(question).to_have_value(DRAFT)


def conflicting_css(ctx, page):
    page.add_style_tag(content="""
        html > margin-study {display:none!important;visibility:hidden!important;opacity:0!important}
    """)
    context_quote(ctx, page)


def covered_dock(ctx, page):
    page.add_style_tag(content="""
        body::after {content:"";position:fixed;inset:0 0 0 70%;z-index:2147483647;background:#111}
    """)
    context_quote(ctx, page)


def clipped_dock(ctx, page):
    # Force an unusable dock even in the top layer. The layout must release
    # the reserved space before presenting the floating fallback.
    page.locator("margin-study").evaluate("""host => {
        const rule = document.createElement('style');
        rule.textContent = '#panel[data-dock=right] {left:180vw !important}';
        host.shadowRoot.append(rule);
    }""")
    context_quote(ctx, page)
    check_restored_space(page)
    expect(page.locator("margin-study #panel")).to_have_attribute("data-dock", "float")


def mac_send(ctx, page):
    context_quote(ctx, page)
    question = page.locator("margin-study #question")
    question.fill(DRAFT)
    start = page.locator("main h2", has_text=TEXT).bounding_box()["y"]
    question.press("Meta+Enter")
    expect(page.locator("margin-study #read")).to_be_visible(timeout=7000)
    expect(page.locator("margin-study .answer")).to_contain_text("Half of the Moon")
    assert abs(page.locator("main h2", has_text=TEXT).bounding_box()["y"] - start) < 2
    panel_visible(page)


def run(ctx):
    ctx.route("https://chatgpt.com/**",
              lambda route: route.fulfill(path=LESSON, content_type="text/html"))
    failures = []
    for case in (normal, context_quote, remount, conflicting_css, covered_dock, clipped_dock, mac_send, resize_and_move):
        page = lesson(ctx)
        try:
            case(ctx, page)
            close_and_scroll(page)
            assert page.evaluate("sent.length") == int(case is mac_send)
            print("PASS", case.__name__, flush=True)
        except Exception as error:
            failures.append(case.__name__)
            print("FAIL", case.__name__, str(error)[:450], flush=True)
        finally:
            page.close()
    if failures:
        raise SystemExit("Failed " + ", ".join(failures))


if __name__ == "__main__":
    ext = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else SOURCE
    with TemporaryDirectory() as profile, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            profile, channel="chromium", headless=True,
            args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}"],
            viewport=VIEWPORT, color_scheme="dark", device_scale_factor=2, locale="fr-FR",
        )
        try:
            run(ctx)
        finally:
            ctx.close()
