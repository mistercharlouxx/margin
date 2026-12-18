"""Offline, multi-turn regressions for the current-reply and recovery paths."""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from outputs import SOURCE, fixture, load_code, select


# Several kinds of content in the same assistant turn. The first table sits
# outside the markdown container, as it does in some ChatGPT layouts.
REPORT = """
<div class="markdown"><p>Survey of three runners</p>
  <figure><img alt="Three finishers" width="72" height="32">
    <figcaption>Finish times in minutes</figcaption></figure>
  <ul><li>Population means the group.</li><li>Variable means what we measure.</li></ul>
</div>
<div role="img" aria-label="Timing diagram"><div>Runner A</div><div>16 minutes</div></div>
<div><table><thead><tr><th>Concept</th><th>Example</th></tr></thead>
  <tbody><tr><td>Population</td><td>All runners</td></tr>
  <tr><td>Individual</td><td>One runner</td></tr></tbody></table></div>
<div class="markdown"><h3>Quick reference</h3>
  <table><tr><th>Type</th><th>Action</th></tr>
    <tr><td>Continuous</td><td>Measure</td></tr>
    <tr><td>Discrete</td><td>Count</td></tr></table>
  <p>Remember the distinction.</p></div>
"""
# Old turn has both explicit role markers and response actions. Later turns may
# lack either or both. An outer <article> can wrap the entire transcript.
SETUP = r"""({layout, report}) => {
  const thread = document.createElement(['group','bare','manual'].includes(layout) ? 'article' : 'div');
  main.replaceChildren(thread);
  const old = '<div>OLD_UPLOAD.pdf</div><p>OLD_PROMPT</p>';
  const lesson = '<h2>OLD_ROADMAP</h2>' + '<p>Older course material.</p>'.repeat(18)
      + '<p id="topic-passage">Sampling units</p>' + '<p>Read on.</p>'.repeat(18);
  const actions = '<div role="toolbar"><button aria-label="Good response">IGNORE_CONTROLS</button>'
    + '<button aria-label="Read aloud">IGNORE_CONTROLS</button></div>';
  const row = (who, html, tagged, buttons) => {
    const section = document.createElement('section');
    if (tagged) section.dataset.messageAuthorRole = who;
    const bubble = document.createElement('div');
    if (who === 'user') {
      bubble.className = 'whitespace-pre-wrap';
      bubble.style = 'white-space:pre-wrap;max-width:70%;margin-left:auto;background:#ffe8fa;padding:12px';
    }
    bubble.innerHTML = html;
    section.append(bubble);
    if (buttons && who === 'assistant') section.insertAdjacentHTML('beforeend', actions);
    thread.append(section);
    return bubble;
  };
  row('user', old, layout !== 'bare', false);
  row('assistant', '<div class="markdown">' + lesson + '</div>', layout !== 'bare', true);
  row('user', 'PREVIOUS_QUESTION', layout !== 'bare', false);
  row('assistant', '<p>PREVIOUS_REPLY</p>', layout !== 'bare', true);
  const tagged = !['bare', 'mixed', 'send'].includes(layout);
  const startQuestion = text => {
    const echo = row('user', '', tagged, false);
    echo.textContent = text;
    return row('assistant', '', tagged, layout !== 'mixed');
  };
  window.postNative = () => {
    const reply = startQuestion('NEWEST_QUESTION');
    stop.hidden = false;
    window.complete = () => { reply.innerHTML = report; stop.hidden = true; };
  };
  if (!['send', 'recovery', 'manual', 'refresh'].includes(layout)) {
    postNative();
    if (layout !== 'pending') complete();
  }
  if (layout === 'unmarked') {
    thread.outerHTML = '<article><div><h2>OLD_ROADMAP</h2><p>OLDER_LESSON</p></div>'
      + '<div><span>Selected passage:</span><div>Sampling units</div>'
      + '<b>My question:</b><div>NEWEST_QUESTION</div></div><div>' + report + '</div></article>';
  }
  if (layout === 'hidden') {
    for (const attr of ['style="display:none"', 'aria-hidden="true"', 'inert']) {
      thread.insertAdjacentHTML('beforeend', '<div ' + attr + '><div data-turn="assistant">'
        + '<p>HIDDEN_REPLY</p>' + actions + '</div></div>');
    }
  }
  const decoy = document.createElement('aside');
  decoy.innerHTML = '<div data-message-author-role="assistant">SECONDARY_CHAT</div>';
  document.body.append(decoy);
  document.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    sent.push(editor.innerText.trim());
    editor.replaceChildren();
    send.hidden = true;
    stop.hidden = false;
    const reply = startQuestion(sent.at(-1));
    scroller.scrollTop = scroller.scrollHeight;
    window.complete = () => {
      reply.innerHTML = report;
      scroller.scrollTop = scroller.scrollHeight;
      stop.hidden = true;
      send.hidden = false;
    };
    if (layout === 'send') {
      setTimeout(() => { reply.innerHTML = '<p>Survey of three runners</p>'; }, 140);
    }
  }, true);
}"""

FORBIDDEN = ('OLD_', 'PREVIOUS_', 'NEWEST_QUESTION', 'IGNORE_CONTROLS',
             'SECONDARY_CHAT', 'HIDDEN_REPLY')


def check_reply(ui):
    answer = ui.locator('.answer').last
    expect(answer).to_contain_text('Remember the distinction.', timeout=3500)
    text = answer.inner_text()
    for word in FORBIDDEN:
        assert word not in text, f'{word} leaked into current reply, which starts with {text[:80]!r}'
    for word in ('Survey of three runners', 'Three finishers', 'Finish times in minutes', 'Runner A',
                 '16 minutes', 'All runners', 'Discrete'):
        assert text.count(word) == 1, f'{word} missing or duplicated in {text[:420]!r}'
    expect(answer.locator('table')).to_have_count(2)
    expect(answer.locator('tr')).to_have_count(6)
    expect(answer.locator('li')).to_have_count(2)


def check_tabs(context, page, ui):
    # A second ChatGPT tab has its own transcript and no active Margin thread.
    other = context.new_page()
    try:
        other.route("https://chatgpt.com/**", lambda route: route.fulfill(
            path=Path(__file__).with_name("lesson.html"), content_type="text/html"
        ))
        other.goto("https://chatgpt.com/c/tides")
        load_code(other, SOURCE)
        second = other.locator('margin-study')
        expect(second.locator('#panel')).to_be_hidden()
        expect(second.locator('#thread section')).to_have_count(0)
        expect(second.locator('#quote')).to_be_empty()
        other.keyboard.press('Alt+Shift+m')
        expect(second.locator('#thread')).to_contain_text('Reading the tides')
        assert 'runners' not in second.locator('#thread').inner_text()
        page.bring_to_front()
        check_reply(ui)
        assert 'tides' not in ui.locator('#thread').inner_text()
    finally:
        other.close()


def run(pw, layout):
    context, page = fixture(pw)
    try:
        page.set_default_timeout(3900)
        # On the lightweight client several prose fragments can all carry the
        # same marker. Their containing answer is still a single turn.
        report = REPORT.replace('class="markdown"', 'data-assistant-markdown') if layout == 'islands' else REPORT
        page.evaluate(SETUP, {'layout': layout, 'report': report})
        load_code(page, SOURCE)
        ui = page.locator('margin-study')
        asked = layout in ('send', 'manual', 'recovery')
        if asked:
            passage = page.locator('#topic-passage')
            select(page, passage)
            start = passage.bounding_box()['y']
            ui.locator('#question').fill("Give a sports example.")
            ui.locator('#send').click()
            page.wait_for_function('sent.length === 1')
            if layout == 'send':
                expect(ui.locator('.answer').last).to_contain_text('Survey of three', timeout=2100)
                page.evaluate('complete()')
            else:
                # A slow response exposes the recovery controls. A stale
                # answer must never be treated as confirmation of this send.
                button = ui.locator('#showLatest')
                expect(button).to_be_visible(timeout=10500)
                if layout == 'manual':
                    # Deliver the missed turn and recover in one browser task,
                    # before the automatic watcher can take the same result.
                    button.evaluate('e => { complete(); e.click(); }')
                else:
                    button.click()
                    text = ui.locator('#thread').inner_text()
                    assert not any(w in text for w in FORBIDDEN), f'Stale manual reply: {text[:80]}'
                    page.evaluate('complete()')
            check_reply(ui)
            expect(ui.locator('#read')).to_be_visible(timeout=6000)
            assert abs(passage.bounding_box()['y'] - start) < 2, 'The article jumped on send'
        else:
            page.keyboard.press('Alt+Shift+m')
            expect(ui.locator('#panel')).to_be_visible()
            if layout == 'refresh':
                expect(ui.locator('#thread')).to_contain_text('PREVIOUS_REPLY')
                ui.locator('#question').fill("Keep this draft.")
                page.evaluate('postNative()')
                expect(ui.locator('#thread')).not_to_contain_text('PREVIOUS_REPLY', timeout=1800)
                page.evaluate('complete()')
                expect(ui.locator('#question')).to_have_value('Keep this draft.')
            if layout == 'pending':
                assert not any(w in ui.locator('#thread').inner_text() for w in FORBIDDEN), 'Stale preview while waiting'
                page.evaluate('complete()')
            check_reply(ui)
        expect(ui.locator('.answer')).to_have_count(1)
        if layout == 'tabs':
            check_tabs(context, page, ui)
        assert page.evaluate('sent.length') == int(asked)
        page.evaluate('switchLesson("tides")')
        expect(ui.locator('#panel')).to_be_hidden()
        page.keyboard.press('Alt+Shift+m')
        expect(ui.locator('#thread')).to_contain_text('Reading the tides')
        assert 'runners' not in ui.locator('#thread').inner_text()
        expect(ui.locator('#quote')).to_be_empty()
        assert len(context.pages) == 1
    finally:
        context.close()
        context.browser.close()


if __name__ == '__main__':
    cases = ['group', 'bare', 'mixed', 'unmarked', 'islands', 'hidden', 'pending', 'refresh',
             'send', 'manual', 'recovery', 'tabs']
    failures = []
    with sync_playwright() as pw:
        for case in sys.argv[1:] or cases:
            if case not in cases:
                raise SystemExit('Unknown case ' + case)
            try:
                run(pw, case)
                print('PASS', case, flush=True)
            except Exception as error:
                failures.append(case)
                print('FAIL', case, str(error)[:450], flush=True)
    if failures:
        raise SystemExit('Failed ' + ', '.join(failures))
