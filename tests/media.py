"""Local rendering and resource isolation for mixed replies and formulas."""
from playwright.sync_api import sync_playwright
from outputs import SOURCE, SETUP, fixture, load_code

body = r'''<div><h2>Measurements and counts</h2><p>Discrete variables count whole things.</p>
<figure><button><img id=pic alt="Three ripe apples" width="160" height="90"></button><figcaption>Whole numbers only</figcaption></figure>
<svg width="200" height="80" aria-label="Distribution"><title>Distribution</title><text x="0" y="12">red</text><text x="50" y="12">blue</text><text hidden>IGNORE_HIDDEN</text></svg>
<div role=img aria-label='Height comparison'><div>Case A</div><div>Case B</div></div><div role=grid aria-label="Significant data points"><div role=rowgroup><div class="outer"><div role=row><div><div role=columnheader>One</div><div role=columnheader>Two</div><div role=columnheader>Three</div></div></div></div></div>
<div role=rowgroup><div role=row><div role=rowheader>Observation</div><div role=gridcell aria-colspan=2><p>12.31 cm</p></div></div></div></div>
<iframe title="Dataviz app" srcdoc="PRIVATE_FRAME"></iframe><audio controls title="Audiobook"></audio><video title="Replay"></video><canvas></canvas><svg width=12 height=12></svg>
<table><tr><th>Actions</th><th>Types</th></tr><tr><td rowspan=2>Rank</td><td>Order</td></tr><tr><td>Nominal</td></tr></table>
<pre><code>one</code>\n<code>two</code></pre>
<ul><li><a href="javascript:alert('XSS')">Check this</a></li></ul></div>'''
with sync_playwright() as p:
    c,t=fixture(p)
    t.evaluate(SETUP,dict(marked=True,initial=body,response=body))
    t.evaluate('''() => {let bitmap=document.createElement("canvas");bitmap.width=150;bitmap.height=90;let ctx=bitmap.getContext("2d");ctx.fillStyle="red";for(let x=0;x<3;x++){ctx.beginPath();ctx.arc(25+x*50,45,20,0,2*Math.PI);ctx.fill()}document.getElementById("pic").src=bitmap.toDataURL();}''')
    load_code(t,SOURCE)
    t.keyboard.press('Alt+Shift+m')
    t.wait_for_timeout(450)
    q=t.locator('margin-study .answer')
    txt=q.inner_text()
    for word in ('Three ripe apples', 'Distribution', 'red', 'blue', 'Dataviz app','Audiobook','Replay','Chart in the main conversation','Check this','12.31 cm','Rank','one','two'):
        assert word in txt,word
    for word in ('PRIVATE_FRAME','IGNORE_HIDDEN','Diagram in'):
        assert word not in txt
    assert q.locator("script,a,button,iframe,audio,video,canvas,svg,style,link").count()==0
    assert q.locator("img").count()==1
    assert q.locator("img").get_attribute("src").startswith("data:image/webp")
    assert q.locator("table").count()==2
    assert q.locator("td[colspan='2']").count()==1
    assert q.locator("td[rowspan='2']").count()==1
    assert q.locator('caption').count()==1
    print('PASS rich mixed')
    c.close()
    c.browser.close()

body = r'''<div><p>Consider a formula</p>
<span data-tex="\href{https://example.test/}{z}"></span>
<span data-tex="\includegraphics{https://example.test/m.png}"></span>
<span data-tex="\htmlStyle{color:red}{z}"></span>
<span data-tex="\url{https://example.test/abc}"></span>
<span data-tex="\def\a{\a}\a"></span>
<span data-tex="a+b"></span>
<math><semantics><mfrac><mn>5</mn><mn>9</mn></mfrac><annotation encoding='application/x-tex'>5/9</annotation></semantics></math></div>'''
with sync_playwright() as p:
    c,t=fixture(p)
    urls=[]
    t.on('request',lambda r: urls.append(r.url))
    t.route("https://example.test/**",lambda r:r.abort())
    t.evaluate(SETUP,dict(marked=True,initial=body,response=body))
    load_code(t,SOURCE)
    t.keyboard.press('Alt+Shift+m')
    t.wait_for_timeout(450)
    q=t.locator('margin-study .answer')
    assert not urls,urls
    assert q.locator("script,a,button,iframe,audio,video,canvas,svg,style,link,img").count()==0
    print('PASS math restrictions')
    c.close()
    c.browser.close()
