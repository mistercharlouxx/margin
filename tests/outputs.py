"""Offline DOM regressions for the growth-rate screenshot. No network or user data."""
import re
import sys
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
import json
def load_code(t,path,prelude=''):
    p=Path(path)
    scripts=json.loads((p/'manifest.json').read_text())['content_scripts'][0]
    cdp=t.context.new_cdp_session(t)
    cdp.send("Page.enable")
    frame=cdp.send("Page.getFrameTree")['frameTree']['frame']['id']
    world=cdp.send('Page.createIsolatedWorld',{'frameId':frame,'worldName':'extension-test'})['executionContextId']
    cdp.send("DOM.enable")
    cdp.send("CSS.enable")
    for f in scripts['css']:
        css=cdp.send("CSS.createStyleSheet",{'frameId':frame})
        cdp.send("CSS.setStyleSheetText",{**css, "text":(p/f).read_text()})
    def evaluate(js):
        result=cdp.send("Runtime.evaluate",{'contextId':world,'expression':js,'returnByValue':True})
        if 'exceptionDetails' in result: raise RuntimeError(result['exceptionDetails']['exception']['description'])
        return result['result'].get('value')
    if prelude:evaluate(prelude)
    for f in scripts['js']:
        evaluate((p/f).read_text())
    return evaluate

from playwright.sync_api import expect

def select(t, element):
    element.evaluate("""e=>{e.scrollIntoView({block:'center', behavior:'instant'});}""")
    t.wait_for_timeout(300)
    element.evaluate("""e=>{
        let r=new Range();r.selectNodeContents(e);
        let s=getSelection();s.removeAllRanges();s.addRange(r);
        e.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}))
    }""")
    t.locator("margin-study #ask").click(timeout=3000)

def fixture(p,viewport={'width':1440,'height':920}):
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium'), args=['--no-sandbox'],headless=True)
    c=browser.new_context(viewport=viewport)
    t=c.new_page()
    t.route("https://chatgpt.com/**",lambda route:route.fulfill(path=str(Path(__file__).with_name("lesson.html")),content_type='text/html'))
    t.goto('https://chatgpt.com/c/moon')
    return c,t

SOURCE = Path(__file__).resolve().parents[1] / "extension"
MATH = r'''<span class="katex">
<span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics>
<mrow><mi>t</mi><mo>=</mo><msqrt><mn>1.8</mn></msqrt><mo>−</mo><mn>1</mn></mrow>
<annotation encoding="application/x-tex">t=\sqrt{1.8}-1</annotation></semantics></math></span>
<span aria-hidden="true" class="katex-html"><span>t</span><span>=</span><span>√</span><span>1.8</span><span>−</span><span>1</span></span></span>'''
TABLE = f'''<table><thead><tr><th>Concept</th><th>Formula</th><th>What is it used for?</th></tr></thead>
<tbody><tr><td>Average growth rate</td><td>{MATH}</td><td>Compound growth</td></tr>
<tr><td>Total change</td><td>€180 − €100</td><td>Absolute gain</td></tr></tbody></table>'''
CODE = '''<div><button>Copy code</button><pre><code><span>if</span> value &lt; 180:
    value *= 1.5
    print(value)</code></pre></div>'''
LIST = '''<ul><li>Year 1 grows by <strong>20%</strong>.</li><li>Year 2 grows by 50%.</li></ul>'''
QUOTE = '''<blockquote>Both methods give the same final amount.</blockquote>'''
START = '''<h3>Average growth rate</h3><p>This investment starts at €100.</p>'''
FINAL = '''<p>Result <strong>34.16%</strong> per year.</p>'''
BODY = START + LIST + TABLE + CODE + QUOTE + FINAL
GRID = '''<div role="grid"><div role="row"><div role="columnheader">Period</div><div role="columnheader">Amount</div></div><div role="row"><div role="gridcell">Year two</div><div role="gridcell">€180</div></div></div>'''
MATHML = '''<math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mn>180</mn><mn>100</mn></mfrac><mo>=</mo><mn>1.8</mn></math>'''
TEX = r'''<span data-latex="t=\sqrt{1.8}-1">t=1.8</span>'''
MEDIA = '''<div><figure><canvas aria-label="Growth chart"></canvas><figcaption>Growth over two years</figcaption></figure><p><a href="#details">Source notes</a></p><button>IGNORE_CONTROL</button><div style="display:none">IGNORE_HIDDEN</div></div>'''
STYLES = """
.katex-mathml {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);}
.katex-html span {display:block}
#column {width:min(720px,92%); margin:30px auto;}
#column td,#column th {padding:8px; border:1px solid #ccc}
#column table {border-collapse:collapse}
#column [role=toolbar] button {width:auto;font-size:12px}
"""
SETUP = r"""({marked, initial, response})=>{
  const column = document.createElement('div');
  scroller.replaceChildren(column);
  column.id='column';
  const turn = (who,body) => {
    const row=document.createElement(marked?'article':'div');
    if(marked) row.dataset.messageAuthorRole=who;
    const bubble = document.createElement('div');
    if (marked) bubble.className=who==='assistant'?'markdown prose':'whitespace-pre-wrap';
    if (who==='user') bubble.style='max-width:70%;margin-left:auto;background:#ffe8fa;padding:12px;white-space:pre-wrap;';
    bubble.innerHTML=body;
    const toolbar=document.createElement('div');
    toolbar.setAttribute('role','toolbar');
    const actions=who==='assistant'?['Copy','Good response','Read aloud','More options']:['Copy','Edit'];
    for(const action of actions) {
       const b=document.createElement('button');
       b.setAttribute('aria-label',action);
       b.textContent='IGNORE_'+action;
       toolbar.append(b);
    }
    const inner=document.createElement('div');
    row.append(inner);
    inner.append(bubble, toolbar);
    const gap=document.createElement('div');
    gap.style.height='8px';
    column.append(row,gap);
    return bubble;
  };
  turn('user','Old question');
  turn('assistant','<p>STALE response</p>');
  turn('user','Explain the annual growth formula');
  window.intro=turn('assistant',initial);
  window.appendReply=()=>{
    turn('user','New question outside Margin');
    const update=turn('assistant','<p>New streamed response</p>');
    setTimeout(()=>update.innerHTML=response,750);
  };
  const decoy=document.createElement('aside');
  decoy.innerHTML='<p>Sidebar resource</p><div data-message-author-role="assistant">PRIVATE OTHER CHAT</div>';
  document.body.append(decoy);
  document.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();
    event.stopImmediatePropagation();
    sent.push(editor.innerText.trim());
    editor.replaceChildren();
    send.hidden=true;
    stop.hidden=false;
    const echo=turn('user','');
    for (const line of sent.at(-1).split(/\n/)) {
      const part=document.createElement('div');
      part.textContent=line;
      echo.append(part);
    }
    const reply=turn('assistant','');
    scroller.scrollTop=scroller.scrollHeight;
    setTimeout(()=>{reply.innerHTML='<p>First growth step</p>';scroller.scrollTop=scroller.scrollHeight;},180);
    setTimeout(()=>{
       reply.innerHTML=response;
       scroller.scrollTop=scroller.scrollHeight;
       stop.hidden=true;
       send.hidden=false;
    },950);
  },true);
  window.nextChat=()=>{
    history.pushState({},'','/c/other');
    column.replaceChildren();
    turn('user','What is the capital of Greece?');
    turn('assistant','<p>Athens is the capital.</p>');
    scroller.scrollTop=0;
  };
}"""
def check_table(root):
    expect(root.locator("table")).to_have_count(1,timeout=1200)
    expect(root.locator('tr')).to_have_count(3)
    expect(root.locator('th')).to_have_count(3)
    expect(root.locator('td')).to_have_count(6)
    expect(root.locator('td').nth(0)).to_have_text('Average growth rate')
    math=root.locator('td').nth(1).inner_text()
    assert math.count('1.8')==1 and ('√' in math or 'sqrt' in math or root.locator('msqrt').count()),repr(math)
    expect(root.locator('td').last).to_have_text('Absolute gain')

def check_rich(node):
    check_table(node)
    expect(node.locator("li")).to_have_count(2)
    expect(node.locator("blockquote")).to_contain_text("same final amount")
    expect(node.locator("pre")).to_have_count(1)
    code=node.locator("pre").text_content()
    assert 'if value < 180:\n    value *= 1.5\n    print(value)' in code,repr(code)
    value=node.inner_text()
    for word in ('€100','20%','50%','34.16%','€180','per year.'):
        assert word in value, (word,value)
    for word in ('Copy code','IGNORE_','Sidebar resource','STALE','PRIVATE OTHER CHAT','Explain the annual growth formula'):
        assert word not in value, (word,value)

def run(p, marked, kind, initial, response=BODY):
    c,t=fixture(p)
    try:
        t.set_default_timeout(3700)
        t.add_style_tag(content=STYLES)
        t.evaluate(SETUP,dict(marked=marked,initial=initial,response=response))
        ev=load_code(t,SOURCE,prelude="""
          window.speechSynthesis.speak=part=>(window.readingParts??=[]).push(part);
          window.speechSynthesis.cancel=()=>{};
        """)
        ui=t.locator('margin-study')
        latest=ui.locator('.answer').last
        if kind.startswith('ask'):
            target=t.locator('#column .katex-html' if kind=='ask-glyph' else '#column table').first
            select(t,target)
            y=target.bounding_box()['y']
            q=ui.locator('#quote')
            if kind=='ask-table':
                check_table(q)
            ui.locator('#question').fill("Explain this more simply.")
            ui.locator('#send').click()
            t.wait_for_function("sent.length===1")
            value=t.evaluate("sent[0]")
            if kind=='ask-glyph':
                assert value.count('1.8')==1 and ('sqrt' in value or '√' in value),repr(value)
                assert 'Compound growth' not in value and 'Absolute gain' not in value,repr(value)
            if kind=='ask-table':
                for word in ('Concept','Formula','Average growth rate','Compound growth','Total change','Absolute gain','Explain this more simply.'):
                    assert value.count(word)==1, (word,repr(value))
                assert value.count('1.8')==1 and ('sqrt' in value or '√' in value),repr(value)
                assert not re.search(r'\n\s*=\s*\n',value),repr(value)
            expect(latest).to_contain_text('First growth step',timeout=1550)
            expect(latest).to_contain_text('34.16%',timeout=2700)
            expect(ui.locator('#read')).to_be_visible(timeout=6500)
            check_rich(latest)
            assert abs(target.bounding_box()['y']-y)<2,(target.bounding_box(),y)
            assert t.evaluate('sent.length')==1
            ui.locator('#read').click()
            voice=ev("(()=>{for(let i=0;i<readingParts.length&&i<400;i++)readingParts[i].onend();return readingParts.map(p=>p.text).join(' ')})()")
            for word in ('Compound growth','€180','34.16%','value *= 1.5'):
                assert word in voice,(word,voice)
            assert 'IGNORE_' not in voice and voice.count('1.8')==1,voice
        else:
            t.keyboard.press("Alt+Shift+m")
            expect(latest).to_be_visible(timeout=1900)
            if kind=='rich':
                check_rich(latest)
            elif kind=='table':
                check_table(latest)
            elif kind=='code':
                assert 'print(value)' in latest.locator('pre').text_content()
            elif kind=='formula':
                assert latest.inner_text().count('1.8')==1,latest.inner_text()
            elif kind=='grid':
                expect(latest.locator('table tr')).to_have_count(2)
                expect(latest.locator('td').last).to_have_text('€180')
            elif kind=='mathml':
                expect(latest.locator('math mfrac')).to_have_count(1)
                assert latest.text_content().count('1.8')==1, latest.text_content()
            elif kind=='tex':
                expect(latest.locator('math msqrt')).to_have_count(1)
                assert latest.text_content().count('1.8')==1, latest.text_content()
            elif kind=='media':
                expect(latest).to_contain_text("Growth chart")
                expect(latest).to_contain_text("Growth over two years")
                expect(latest).to_contain_text("Source notes")
                expect(latest.locator("canvas,button,script,[onclick],iframe")).to_have_count(0)
            elif kind=='tracking':
                expect(latest).to_contain_text("Short standalone answer")
                ui.locator('#question').fill("Keep my unsent question")
                t.evaluate("appendReply()")
                expect(latest).to_contain_text("New streamed response",timeout=1400)
                expect(latest).to_contain_text("34.16%",timeout=2200)
                check_rich(latest)
                expect(ui.locator('.answer')).to_have_count(1)
                expect(ui.locator('#question')).to_have_value('Keep my unsent question')
            elif kind=='list':
                expect(latest.locator('li')).to_have_count(2)
            else:
                expect(latest).to_contain_text("Short standalone answer")
            assert 'IGNORE_' not in latest.inner_text()
            assert t.evaluate('sent.length')==0
        t.evaluate('nextChat()')
        expect(ui.locator('#panel')).to_be_hidden()
        expect(ui.locator('#quote')).to_have_text('')
        t.keyboard.press('Alt+Shift+m')
        expect(latest).to_contain_text('Athens is the capital.',timeout=2000)
        assert "growth" not in ui.locator('#thread').inner_text().lower()
        assert len(c.pages)==1
    finally:
        c.close()
        c.browser.close()
if __name__=='__main__':
    cases={'rich':BODY,'table':TABLE,'code':CODE,'formula':MATH,'list':LIST,'plain':'<div>Short standalone answer</div>','ask-table':BODY,'ask-reply':BODY,'ask-glyph':BODY}
    cases.update(grid=GRID,mathml=MATHML,tex=TEX,media=MEDIA,tracking=cases['plain'])
    failures=[]
    with sync_playwright() as p:
        for marked in (True,False):
            for kind,initial in cases.items():
                label=('tagged' if marked else 'anonymous')+' '+kind
                if len(sys.argv)>1 and kind not in sys.argv[1:]: continue
                try:
                    run(p,marked,kind,initial)
                    print('PASS',label,flush=True)
                except Exception as e:
                    failures.append(label)
                    print('FAIL',label,str(e)[:390],flush=True)
    if failures: raise SystemExit('Failed '+', '.join(failures))
