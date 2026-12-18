(() => {
  // A turn is a single speaker's message. An article, role=article or
  // data-message-id by itself does not establish a boundary. Some clients
  // use a single article for the entire course, including several questions.
  const region = "[data-conversation-transcript], main, [role=main], [data-slot=conversation]";
  const outside = [
    "margin-study","aside","nav","header","footer","form","template","[hidden]",
    "[inert]","[aria-hidden=true]","[role=navigation]","[role=dialog]","[role=menu]",
    "[role=search]","[role=textbox]","[contenteditable=true]","[data-testid*=side-chat]",
    "[data-testid*=sidechat]","[data-testid=composer]","[data-composer]",
    "[data-type=unified-composer]","[data-privacy-notice]","[data-mobile-disclosure-thread-end]",
    "[data-testid*=disclaimer]","[data-testid*=reasoning]","[data-testid=thoughts]"
  ].join(",");
  const user = '[data-message-author-role=user],[data-message-role=user],[data-author-role=user],[data-turn=user],[data-role=user],[data-testid=user-message],[data-user-message-copy]';
  const assistant = '[data-message-author-role=assistant],[data-message-role=assistant],[data-author-role=assistant],[data-turn=assistant],[data-role=assistant],[data-testid=assistant-message]';
  const bubble = '.user-message-bubble-color,[data-testid=user-message-bubble],.whitespace-pre-wrap';
  const prose = '.markdown,.prose,[data-assistant-markdown],[data-message-content]';
  const box = 'article,[role=article],[data-turn-id],[data-testid^="conversation-turn-"],[data-message-id]';
  const messages = [user,assistant,box,prose].join(",");
  const tools = '[role=toolbar],[aria-label*="good response" i],[aria-label*="bad response" i],[aria-label*="read aloud" i],[aria-label*="copy response" i],[aria-label*="edit message" i],[data-testid*=good-response],[data-testid*=bad-response],[data-testid=copy-turn-action-button]';
  const leaf = "p,h1,h2,h3,h4,h5,h6,pre,ol,ul,blockquote,table,[role=table],[role=grid],figure,math,.katex,mjx-container,[data-latex],[data-tex],canvas,img,video,audio,iframe,[role=img],svg:has(text),svg[aria-label],svg:has(circle),[dir=auto]";
  const anchors = [messages,bubble,tools,leaf,".sr-only","[data-message-author]"].join(",");
  let known = new WeakMap();
  const boundaries = [user,assistant,box,bubble].join(",");
  function addsBoundary(change) {
    return [...change.addedNodes].some(n => n.nodeType === 1
      ? n.matches(boundaries) || n.querySelector(boundaries)
      : n.nodeType === 3 && n.data.trimStart().startsWith("Selected passage:"));
  }
  const shown = node => {
    if (node.closest(outside)) return false;
    const style = getComputedStyle(node);
    return style.visibility !== "hidden" && (node.getClientRects().length || style.display === "contents");
  };
  function root() {
    // Don't read a retained, hidden router page or a native side chat.
    for (const selector of ["[data-conversation-transcript]", "[data-slot=conversation]", "main,[role=main]"]) {
      const current = [...document.querySelectorAll(selector)].findLast(shown);
      if (current) return current;
    }
    return document.body;
  }
  function direct(node) {
    if (node.matches(user)) return "user";
    if (node.matches(assistant)) return "assistant";
    if (node.matches(bubble) && !node.closest('pre,code,table,' + user + ',' + assistant + ',.markdown,.prose,[data-assistant-markdown]')) return "user";
    const title = node.querySelector(':scope > .sr-only,:scope > [data-message-author]')?.textContent.trim();
    if (/^(you said|you|user):?$/i.test(title)) return "user";
    if (/^(chatgpt said|chatgpt|assistant):?$/i.test(title)) return "assistant";
  }
  const role = node => known.get(node) || direct(node);

  // Anonymous workspaces sometimes provide neither roles nor toolbars.
  // Recognize Margin's two labels only within a single question bubble.
  function plainPrompts(scope) {
    const prompts = new Set();
    if (!scope.textContent.includes("Selected passage:")) return prompts;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!text.data.trimStart().startsWith("Selected passage:")) continue;
      const start = text.parentElement;
      if (start.closest(outside + "," + user + "," + assistant + "," + bubble + ",pre,code,table")) continue;
      for (let n = start; n && n !== scope; n = n.parentElement) {
        const value = n.textContent.trim();
        if (!value.startsWith("Selected passage:")) break;
        if (/My question:\s*\S/.test(value)) {
          if (!n.querySelector("article,table," + assistant)) prompts.add(n);
          break;
        }
      }
    }
    return prompts;
  }
  function turns() {
    const scope = root();
    // Build a sparse tree from landmarks, avoiding walks through individual
    // equation glyphs, table cells and syntax-highlighted code tokens.
    const tree = new Map();
    function include(n) {
      if (tree.has(n)) return tree.get(n);
      const entry = {node:n, children:[]};
      tree.set(n,entry);
      if (n !== scope) include(n.parentElement).children.push(entry);
      return entry;
    }
    const trunk = include(scope);
    const prompts = plainPrompts(scope);
    const landmarks = [...scope.querySelectorAll(anchors)];
    if (prompts.size) {
      for (const n of prompts) if (!n.matches(anchors)) landmarks.push(n);
      landmarks.sort((a,b) => a === b ? 0 :
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    }
    for (const n of landmarks) {
      if (n.closest(outside)) continue;
      const tool = n.closest('[role=toolbar]') || n;
      if (tool.matches(tools)) {
        if (tool.closest("pre,code,table,[role=grid]")) continue;
        const entry = include(tool);
        entry.end = tool.matches('[aria-label*="edit message" i]') ||
          tool.querySelector('[aria-label*="edit message" i]') ? "user" : "assistant";
        continue;
      }
      if (n.closest("button,[role=button],pre code")) continue;
      if (n.matches('.sr-only,[data-message-author]')) {
        if (n.parentElement !== scope) include(n.parentElement).speaker = direct(n.parentElement);
        continue;
      }
      const entry = include(n);
      entry.speaker = prompts.has(n) ? "user" : direct(n);
      entry.bound = n.matches(box);
      entry.prose = n.matches(prose);
      entry.content = entry.prose || n.matches(leaf);
    }
    const result = [];
    // A row can have multiple prose islands separated by tables and figures.
    // Merge these locally, but stop at another speaker or complete sibling.
    function walk(entry) {
      const {node, speaker, bound, content, end} = entry;
      if (node !== scope && (speaker || bound || end || entry.children.length > 1) && !shown(node)) return [];
      if (end) return [{node,end}];
      const children = entry.children.flatMap(walk);
      const parts = children.filter(x => !x.end);
      const finish = children.find(x => x.end);
      const roles = new Set(parts.map(x => x.speaker).filter(Boolean));
      if (speaker) roles.add(speaker);
      const multiple = roles.size > 1 || (!speaker && parts.slice(0,-1).some(x => x.speaker === "user")) ||
        (!speaker && parts.filter(x => x.complete).length > 1) ||
        parts.some(x => x.split) || children.some((x,i) => x.end && children[i+1] && !children[i+1].end);
      if (node === scope || multiple) {
        return parts.map(x => ({...x,split:true}));
      }
      if (!parts.length && !content && !speaker && !bound) {
        if (!finish) return [];
        // Toolbars are often nested in their own empty layout wrappers.
        const hasBody = [...node.children].some(el => !el.contains(finish.node) &&
          !el.matches("button,[role=button],[role=toolbar],.sr-only") && el.textContent.trim());
        if (!hasBody) return [finish];
      }
      if (parts.length === 1 && !speaker && !finish && !bound && !content) return parts;
      if (parts.some(x => x.complete) && parts.length > 1 && !speaker && !finish && !bound) {
        return parts.map(x => ({...x,split:true}));
      }
      const kind = speaker || parts.find(x => x.speaker)?.speaker || finish?.end;
      const complete = !!(speaker || finish || bound || parts.some(x => x.complete));
      const row = {node, speaker:kind, complete};
      return [row];
    }
    known = new WeakMap();
    for (const part of walk(trunk)) {
      if (!shown(part.node)) continue;
      const kind = part.speaker || "assistant";
      known.set(part.node,kind);
      result.push(part.node);
    }
    return result;
  }
  globalThis.marginTimeline = {root, role, messages, turns, region, outside, addsBoundary};
})();
