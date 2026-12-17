(() => {
  const { role, messages, turns } = marginChat;
  const region = "[data-conversation-transcript], main, [role=main], [data-slot=conversation]";
  const skip = [
    "margin-study","nav","aside","header","footer","form","input","textarea","select",
    "button","script","style","noscript","template","svg","canvas:not([aria-label])","iframe","dialog",
    "[contenteditable]:not([contenteditable=false])","[role=textbox]","[role=navigation]",
    "[role=button]","[role=toolbar]","[role=dialog]","[role=menu]","[role=search]","[role=tooltip]",
    "[hidden]","[aria-hidden=true]","[inert]",".sr-only","[data-message-author]",
    "[data-testid*=side-chat]","[data-testid*=sidechat]","[data-testid=composer]",
    "[data-type=unified-composer]","[data-composer]","[data-slot=composer]"
  ].join(",");
  const prose = "[data-assistant-markdown],.markdown,.prose,[data-message-content]";
  const blocks = "p,h1,h2,h3,h4,pre,li,blockquote,table";
  const turnsOrProse = messages + ", " + prose + ", article";
  const label = /^(?:You said|ChatGPT said|You|ChatGPT):\s*/i;
  const key = text => text.normalize("NFKC").replace(/[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]+/gu, "")
    .replace(/[“”„‟]/gu, '"').replace(/[‘’]/gu, "'");
  const rendered = n => !n.closest(skip) &&
    (n.getClientRects().length || getComputedStyle(n).display === "contents") &&
    getComputedStyle(n).visibility !== "hidden";
  const actions = '[aria-label*="copy response" i], [aria-label*="good response" i], [aria-label*="bad response" i], [aria-label*="read aloud" i], [data-testid*="good-response"], [data-testid*="bad-response"]';
  const content = prose + "," + blocks + "," + marginContent.special;
  const isUser = node => node.closest('[data-message-author-role=user],[data-turn=user],[data-message-role=user],[data-role=user],[data-user-message-copy],[data-author-role=user],[data-testid=user-message]');

  // Preserve inline formatting and paragraph breaks, but don't include copy
  // buttons, controls, hidden labels, sidebar titles or the student's draft.
  function textOf(node) {
    if (!node || node.matches(skip)) return "";
    if (!node.querySelector(skip)) return node.innerText?.trim() || "";
    const result = [];
    function collect(n) {
      if (n.nodeType === 3) { result.push(n.data); return; }
      if (n.nodeType !== 1 || n.matches(skip)) return;
      const style = getComputedStyle(n);
      if (style.display === "none" || style.visibility === "hidden") return;
      const block = !style.display.startsWith("inline") && style.display !== "contents";
      if (block || n.tagName === "BR") result.push("\n");
      n.childNodes.forEach(collect);
      if (block) result.push("\n");
    }
    collect(node);
    return result.join("").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function bodyOf(node) {
    // A single answer can have several prose regions interspersed with
    // separate tables, figures, code blocks and display equations.
    const areas = [...node.querySelectorAll(prose)].filter(n => !n.closest(skip));
    if (areas.length === 1 && ![...node.querySelectorAll(content)].some(n =>
        !n.closest(skip) && !areas[0].contains(n) && !n.contains(areas[0]))) return areas[0];
    return node;
  }
  function answer(node) {
    if (!node) return "";
    const body = bodyOf(node);
    if (body.matches(marginContent.special) || body.querySelector(marginContent.special)) {
      return marginContent.capture(body).speech;
    }
    return textOf(body).replace(/^ChatGPT said:\s*/i, "");
  }

  function display(element, node, text) {
    const body = node && bodyOf(node);
    const rich = body && (body.matches(content) || body.querySelector(content));
    element.classList.toggle("rich", Boolean(rich));
    if (!rich) {
      element.textContent = text;
      return;
    }
    const preview = marginContent.capture(body);
    element.replaceChildren(preview.text ? preview.fragment : text);
  }

  // Match a whole question, including its quoted passage. A single user bubble
  // may be split over several paragraphs, even in an unlabelled workspace.
  // Keep the text-node boundaries so matching never consumes part of a word
  // in another message or a prefix of someone else's question.
  function occurrences(expected) {
    if (!expected) return [];
    const pieces = [];
    let content = "";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 1) return n.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const part = key(n.data);
      if (!part) continue;
      pieces.push({ n, start: content.length });
      content += part;
    }
    const matches = [];
    for (let i = content.indexOf(expected); i >= 0; i = content.indexOf(expected, i + expected.length)) {
      const first = pieces.findIndex(p => p.start === i);
      if (first < 0) continue;
      const end = i + expected.length;
      const next = end === content.length ? pieces.length : pieces.findIndex(p => p.start === end);
      if (next <= first) continue;
      const a = pieces[first].n, b = pieces[next - 1].n;
      let root = a.parentElement;
      while (root && !root.contains(b)) root = root.parentElement;
      if (!root || root === document.body || !rendered(root)) continue;
      const wrapper = root.closest(messages);
      if (wrapper && role(wrapper) === "assistant") continue;
      if (wrapper && role(wrapper) === "user") {
        const body = textOf(wrapper.querySelector("[data-user-message-copy]") || wrapper);
        if (key(body) !== expected && key(body.replace(label, "")) !== expected) continue;
      }
      let echo = root;
      for (let n = root; n && n !== document.body && !n.matches(region); n = n.parentElement) {
        const value = textOf(n);
        if (key(value) !== expected && key(value.replace(label, "")) !== expected) break;
        echo = n;
        if (n.matches(messages) && role(n) === "user") break;
      }
      matches.push({echo, a, b});
    }
    return matches;
  }

  const pendingText = /^(?:thinking|reasoning|working|loading|generating|searching(?: the web)?|thought for [\d ms]+)?[. …]*$/i;
  function follow(prompt) {
    const expected = key(prompt);
    const before = occurrences(expected);
    const previous = new WeakSet();
    for (const n of document.body.querySelectorAll("*")) previous.add(n);
    const changed = new WeakSet();
    let dirty = true, hit;
    const observer = new MutationObserver(records => {
      dirty = true;
      for (const r of records) {
        let n = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        for (; n && !changed.has(n); n = n.parentElement) changed.add(n);
      }
    });
    observer.observe(document.body, {subtree:true, childList:true, characterData:true});
    function findEcho() {
      if (hit?.echo.isConnected && hit.a.isConnected && hit.b.isConnected &&
          hit.echo.contains(hit.a) && hit.echo.contains(hit.b) &&
          hit.a.data === hit.first && hit.b.data === hit.last) return hit.echo;
      if (!dirty) return;
      dirty = false;
      const current = occurrences(expected);
      if (current.length <= before.length) return;
      hit = current.findLast(e => !before.some(old => old.a === e.a && old.b === e.b));
      if (hit) { hit.first = hit.a.data; hit.last = hit.b.data; }
      return hit?.echo;
    }

    // Walk outward past toolbar/spacer wrappers as well as across siblings.
    // Only read a new response after this exact prompt, never the last reply
    // on the page just because the composer emptied.
    function following(echo) {
      for (let n = echo; n && n !== document.body && !n.matches(region); n = n.parentElement) {
        for (let s = n.nextElementSibling; s; s = s.nextElementSibling) {
          if (s.matches(skip) || s.querySelector("textarea,[contenteditable=true]")) continue;
          if (!s.getClientRects().length && getComputedStyle(s).display !== "contents") continue;
          const value = answer(s);
          if (!value || pendingText.test(value)) continue;
          if (previous.has(s) && !changed.has(s)) return;
          const tagged = s.matches(messages) ? s : s.querySelector(messages);
          if (role(s) === "user" || (tagged && role(tagged) === "user")) return {conflict:true};
          if (!tagged && !s.matches(content) && !s.querySelector(content) &&
              !s.matches("[dir=auto]") && !s.querySelector("[dir=auto]") &&
              !(n === echo && s.matches("div,section,article") && !s.matches("[role]") && !s.querySelector("input,button")) &&
              !s.querySelector('[aria-label*="Good response" i], [aria-label*="Read aloud" i]')) return;
          return {reply:s, text:value};
        }
        if (n.matches("article,[data-turn],[data-message-author-role]") && n.parentElement?.matches(region)) break;
      }
    }
    return { findEcho, following, stop() { observer.disconnect(); } };
  }

  function focus() {
    const center = innerHeight * .42;
    const items = turns().filter(n => role(n) === "assistant" && rendered(n));
    const visible = n => {
      const r = n.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight;
    };
    const nearby = nodes => {
      let best, distance = Infinity;
      for (const n of nodes) {
        const r = n.getBoundingClientRect();
        const d = Math.max(0, r.top - center, center - r.bottom);
        if (d < distance && visible(n)) { best = n; distance = d; }
      }
      return best;
    };
    const turn = nearby(items);
    const root = turn || document.querySelector(region) || document.body;
    const candidates = [...root.querySelectorAll(blocks)].filter(n => !n.closest(skip));
    if (!candidates.length) candidates.push(...[...root.querySelectorAll(prose + ",[dir=auto]")].filter(n => !n.closest(skip)));
    return nearby(candidates) || turn || items.at(-1) || candidates.at(-1);
  }
  // Use the entire assistant turn even if the selection is a single word.
  // If the app omits author metadata, prefer the nearest prose container.
  function lessonRoot(element) {
    if (!element?.isConnected) return;
    const marked = turns().find(n => n.contains(element) && role(n) === "assistant");
    if (marked) return marked;
    const area = element.closest(turnsOrProse);
    if (area) return area;
    let node = element.closest(blocks + ",[dir=auto]") || element;
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (parent.matches(region) || parent.querySelector("textarea,[contenteditable=true]," + messages)) break;
      if (parent.querySelectorAll('[role=toolbar], [aria-label^="Copy" i]').length > 1) break;
      if (parent.querySelectorAll("[dir=auto]").length > 1) break;
      if (parent.querySelector("p,li,pre") || parent.childElementCount === 1) node = parent;
      if (node.matches("[dir=auto]") || node.querySelector('[role=toolbar], [aria-label^="Copy" i]')) break;
    }
    return node;
  }
  function lesson(item) {
    if (item?.lesson && !item.root?.isConnected) return item.lesson;
    const root = lessonRoot(item?.root?.isConnected ? item.root : focus());
    return readable(root);
  }
  // Some workspaces omit role attributes and even paragraph tags. The
  // response actions, when present, delimit a complete anonymous answer.
  function actionBody(button) {
    for (let n = button.parentElement; n && n !== document.body && !n.matches(region); n = n.parentElement) {
      if (n.querySelector("textarea,[contenteditable=true]") || n.querySelectorAll('[role=toolbar]').length > 1) break;
      if (!rendered(n) || isUser(n)) continue;
      if (textOf(n)) return n;
    }
  }

  function latestNode() {
    const root = document.querySelector("[data-conversation-transcript]") || document.querySelector(region) || document.body;
    const tagged = turns().findLast(n => role(n) === "assistant" && rendered(n) && answer(n));
    const action = [...root.querySelectorAll(actions)].findLast(n => !n.closest("aside,nav,dialog,[hidden],[inert]"));
    const actionRoot = action && actionBody(action);
    if (actionRoot && (!tagged || (!tagged.contains(actionRoot) && !actionRoot.contains(tagged) &&
        (tagged.compareDocumentPosition(actionRoot) & Node.DOCUMENT_POSITION_FOLLOWING)))) return actionRoot;
    if (tagged) return tagged;
    const candidates = [...root.querySelectorAll(content + ",[dir=auto],article")];
    const node = candidates.findLast(n => rendered(n) && !isUser(n) && textOf(n));
    if (node) return lessonRoot(node);
    if (root !== document.body) {
      return [...root.querySelectorAll("div")].findLast(n =>
        !n.querySelector("textarea,input,[contenteditable=true]") && !isUser(n) &&
        !n.closest('[role=status],[aria-live],[class*="disclaimer"]') && rendered(n) &&
        [...n.childNodes].some(c => c.nodeType === 3 && c.data.trim()));
    }
  }
  function latest() { return answer(latestNode()); }
  function readable(root) {
    if (!root) return "";
    return root.querySelector(marginContent.special) || root.matches(marginContent.special)
      ? marginContent.capture(root).speech : textOf(root);
  }
  function conversation(item) {
    const anchor = item?.root?.isConnected ? item.root : focus();
    if (!anchor) return "";
    let root = anchor.closest(region);
    if (!root) {
      // Narrow unmarked workspaces to the conversation column and stop
      // before including the chat list, tool panels or the composer.
      root = anchor;
      while (root.parentElement && root.parentElement !== document.body) {
        const parent = root.parentElement;
        if (parent.querySelector("nav,aside,[role=navigation],textarea,[contenteditable=true]")) break;
        root = parent;
        if (/auto|scroll/.test(getComputedStyle(root).overflowY)) break;
      }
    }
    return readable(root);
  }
  globalThis.marginTranscript = { skip, latestNode, display, textOf, answer, follow, focus, key, lesson, latest, conversation };
})();
