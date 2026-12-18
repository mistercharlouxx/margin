"""Measure input to next rendered frame on a long offline lesson in Chrome.

Run this separately from other browser tests. Numbers depend on the machine
and exclude display scanout. Check characters and event routing as well.
"""
import statistics
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

from outputs import SOURCE


SETUP = """n => {
  const part = '<h3>Field results</h3><div class="markdown"><table><tr><th>Concept</th><th>Age</th></tr>'
    + '<tr><td>Population</td><td>8–100</td></tr>'.repeat(10)
    + '</table><p>We observed a sample of students in the target population.</p></div>';
  const message = i => '<article data-message-author-role=user>My question ' + i
    + '</article><article data-message-author-role=assistant><div class=markdown><h1>Research '
    + i + '</h1>' + part.repeat(6)
    + '</div><div role=toolbar><button aria-label="Good response">Like</button></div></article>';
  main.innerHTML = Array.from({length:n}, (_,i) => message(i)).join('');
  window.stream = main.lastElementChild.querySelector('.markdown').lastElementChild.lastElementChild;
  const notice = document.createElement('span');
  document.querySelector('header').append(notice);
  window.times = [];
  window.durations = [];
  window.bubbled = 0;
  document.addEventListener('input', e => {
    const at = e.timeStamp;
    requestAnimationFrame(() => setTimeout(() => times.push(performance.now()-at),0));
  },true);
  document.addEventListener('input', e => {
    if (e.target.localName === 'margin-study') bubbled++;
    notice.textContent = 'Saving ' + performance.now();
  });
  new PerformanceObserver(e => {
    for (const item of e.getEntries()) durations.push(item.duration);
  }).observe({type:'longtask'});
  return document.querySelectorAll('*').length;
}"""


def measure(page, field, label):
    field.fill("")
    field.focus()
    page.wait_for_timeout(300)
    page.evaluate("times=[]; durations=[]; bubbled=0")
    if label == "streaming":
        page.evaluate("window.job=setInterval(() => stream.append(' more'),55)")
    text = "how can i interpret the figures above in a simple way"
    start = time.monotonic()
    page.keyboard.type(text, delay=16)
    elapsed = time.monotonic() - start
    if label == "streaming":
        page.evaluate("clearInterval(job)")
        expect(page.locator("margin-study .answer")).to_contain_text("more")
    page.wait_for_timeout(350)
    samples, slow, bubbled = page.evaluate("[times,durations,bubbled]")
    assert len(samples) == len(text), (len(samples),len(text))
    assert field.evaluate("e => e.value ?? e.innerText") == text
    assert not bubbled, "Margin typed into the site's input event handlers"
    p95 = sorted(samples)[int(len(samples) * .95)]
    print(f"{label} | {len(samples)} keys, {elapsed:.2f} s | next frame in ms "
          f"median {statistics.median(samples):.1f}, p95 {p95:.1f}, max {max(samples):.1f} | "
          f"tasks over 50 ms {slow[:6]}")
    assert p95 < 100 and max(samples) < 400, "Slow input, rerun with no concurrent browsers"


if __name__ == "__main__":
    path = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else SOURCE
    with sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            "", channel="chromium", headless=True, device_scale_factor=2,
            args=[f"--disable-extensions-except={path}", f"--load-extension={path}"],
            viewport={"width": 1366, "height": 768},
        )
        try:
            page = ctx.pages[0]
            page.route("https://chatgpt.com/**", lambda route: route.fulfill(
                path=Path(__file__).with_name("lesson.html"), content_type="text/html"))
            page.goto("https://chatgpt.com/c/moon")
            page.locator("margin-study").wait_for(state="attached")
            print("Lesson elements",page.evaluate(SETUP,100))
            page.wait_for_timeout(650)
            page.keyboard.press("Alt+Shift+m")
            expect(page.locator("margin-study .answer")).to_contain_text("Research 99")
            question = page.locator("margin-study #question")
            measure(page,question,"sidebar")
            measure(page,question,"streaming")
            measure(page,page.locator("#prompt-textarea"),"page composer")
        finally:
            ctx.close()
