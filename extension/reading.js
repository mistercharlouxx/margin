(() => {
  const { messages, role, messageId } = marginChat;
  const highlightName = "margin-study-quote";

  function containerFor(element) {
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      if (/(auto|scroll|overlay)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) {
        return node;
      }
    }
    return document.scrollingElement;
  }

  const excluded = [
    "margin-study", "input", "textarea", "select", "[contenteditable=true]", "[role=textbox]",
    "button", "nav", "aside", "[role=navigation]", "[role=menu]", "[role=toolbar]",
    "[aria-hidden=true]", "[hidden]", "[data-message-author-role=user]", "[data-turn=user]",
    "[data-message-role=user]", "[data-user-message-copy]", "[data-author-role=user]"
  ].join(",");
  const elementOf = node => node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;

  function selectedPassage() {
    const selection = document.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0).cloneRange();
    // KaTeX puts the visible glyphs inside an aria-hidden duplicate.
    // A selected glyph represents the whole expression.
    const start = elementOf(range.startContainer)?.closest(".katex,math,mjx-container,[data-latex]");
    const end = elementOf(range.endContainer)?.closest(".katex,math,mjx-container,[data-latex]");
    if (start) range.setStartBefore(start.closest(".katex") || start);
    if (end) range.setEndAfter(end.closest(".katex") || end);
    const element = elementOf(range.commonAncestorContainer);
    if (!element || element.getRootNode() !== document ||
        [range.startContainer, range.endContainer].some(node => elementOf(node)?.closest(excluded))) return;
    // On some ChatGPT versions the text sits outside any author-tagged
    // message. The live range itself is sufficient to quote and scroll.
    let root = element.closest(messages);
    if (root && !role(root)) {
      // A shared article may span the entire conversation. Bind to the
      // selected response before measuring offsets or reading a lesson.
      root = marginChat.turns().find(row => row.contains(element)) || element;
    }
    if (root && role(root) === "user") return;
    if (!root) {
      root = element.closest('article, [data-turn-id], .markdown, [role=article], [data-message-id]');
      if (!root && (element.closest('main, [role=main], [data-conversation-transcript]') ||
          /\/(?:c|uc)\/[^/]+/.test(location.pathname))) {
        root = element;
      }
    }
    if (!root || root === document.body || root === document.documentElement ||
        root.closest(excluded) || element.querySelector('[data-message-author-role=user], [data-turn=user], [data-message-role=user]')) return;
    const formatted = marginContent.selection(range);
    const quote = formatted?.text || selection.toString().trim();
    if (!quote) return;
    const id = messageId(root);
    const prefix = document.createRange();
    prefix.selectNodeContents(root);
    prefix.setEnd(range.startContainer, range.startOffset);
    const offset = prefix.toString().length;
    return {
      path: location.pathname, root, id, range, quote, formatted, selectedText: selection.toString(), raw: range.toString(), offset,
      source: id ? null : root.textContent
    };
  }

  // The host can replace an entire turn while streaming. Restore only inside the same message.
  function locate(passage) {
    if (!passage?.range || passage.path !== location.pathname) return;
    if (passage.root.isConnected && passage.range.toString() === passage.raw) return passage.range;
    if (!passage.raw) return;
    let root;
    if (passage.id) {
      root = document.getElementById(passage.id) ||
        Array.from(document.querySelectorAll(messages + ", [data-message-id], [data-turn-id]"))
          .find(node => messageId(node) === passage.id && !node.closest(excluded));
    } else if (passage.source) {
      // Rebind an unlabelled paragraph only if its complete text and tag
      // have a single match. Never jump to the quote in the submitted prompt.
      const candidates = [...document.getElementsByTagName(passage.root.localName)]
        .filter(n => n.textContent === passage.source && !n.closest(excluded));
      if (candidates.length === 1) root = candidates[0];
    }
    if (!root) return;
    const text = root.textContent;
    let start = passage.offset;
    if (!text.startsWith(passage.raw, start)) {
      start = text.indexOf(passage.raw);
      if (start < 0 || text.lastIndexOf(passage.raw) !== start) return;
    }
    const end = start + passage.raw.length;
    const range = new Range();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let offset = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const next = offset + node.length;
      if (offset <= start && start < next) range.setStart(node, start - offset);
      if (next >= end) {
        range.setEnd(node, end - offset);
        passage.root = root;
        passage.range = range;
        return range;
      }
      offset = next;
    }
  }

  function mark(range) {
    if (!CSS.highlights) return;
    if (range) CSS.highlights.set(highlightName, new Highlight(range));
    else CSS.highlights.delete(highlightName);
  }

  function viewportTop(box) {
    return box === document.scrollingElement ? 0 : box.getBoundingClientRect().top;
  }

  function move(box, top) {
    box.scrollTo({ top, behavior: "instant" });
  }

  function readingBottom() {
    if (document.documentElement.dataset.marginStudy !== "bottom") return innerHeight;
    const panelTop = marginPanel.panel.getBoundingClientRect().top;
    const composer = document.querySelector('#web-mobile-root footer:has(#mobile-composer-prompt)');
    return composer ? Math.min(panelTop, composer.getBoundingClientRect().top - 32) : panelTop;
  }

  function jump(passage) {
    const range = locate(passage);
    if (!range) return false;
    const box = containerFor(passage.root);
    const available = Math.min(box.clientHeight, readingBottom() - viewportTop(box));
    const target = viewportTop(box) + Math.max(50, available * 0.26);
    move(box, box.scrollTop + range.getBoundingClientRect().top - target);
    mark(range);
    return true;
  }

  // Preserve the vertical position of text through line wrapping when docking or closing.
  function dock(open, passage, applyLayout) {
    const range = passage && locate(passage);
    const box = range && containerFor(passage.root);
    const top = range?.getBoundingClientRect().top;
    let focus = range;
    if (box && (top < viewportTop(box) || top > viewportTop(box) + box.clientHeight)) {
      const view = passage.root.closest("main") || document.querySelector("main");
      const midpoint = viewportTop(box) + box.clientHeight * 0.35;
      const blocks = view?.querySelectorAll("p, h2, h3, pre, li") || [];
      focus = Array.from(blocks).find(block => block.getBoundingClientRect().bottom >= midpoint) || range;
    }
    const y = focus?.getBoundingClientRect().top;
    applyLayout();
    if (focus) {
      const rect = focus.getBoundingClientRect();
      const covered = open && document.documentElement.dataset.marginStudy === "bottom"
        && focus === range && y + rect.height > readingBottom();
      if (covered) jump(passage);
      else move(box, box.scrollTop + rect.top - y);
    }
    mark(open ? range : null);
  }

  // Include containers that only *become* scrollable once ChatGPT adds the
  // new messages. The workspace, transcript, and document can all move.
  function surfaces(anchor) {
    const boxes = [];
    for (let n = anchor; n && n !== document.scrollingElement; n = n.parentElement) {
      if (/(auto|scroll|overlay|hidden)/.test(getComputedStyle(n).overflowY)) boxes.push(n);
    }
    boxes.push(document.scrollingElement);
    return boxes;
  }

  let holding;
  function keepPlace(passage) {
    holding?.stop();
    const path = location.pathname;
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    let anchor, points = [], anchorY, frame, timeout, dragging = false, manualUntil = 0;
    let dirty = true, settling = false;

    function attach() {
      const range = locate(passage);
      anchor = range ? elementOf(range.startContainer) : marginTranscript.focus() || document.body;
      const previous = points;
      const boxes = surfaces(anchor);
      points = boxes.map((box, i) => {
        const original = previous.find(p => p.box === box);
        if (original) return original;
        // A re-render may replace a scroll area and initialize the new one at the end.
        const old = previous.find(p => !p.box.isConnected && box.id && box.id === p.box.id)
          || previous[previous.length - boxes.length + i];
        return { box, top: old && !old.box.isConnected ? old.top : previous.length ? 0 : box.scrollTop };
      });
    }
    attach();
    const primary = () => points.find(({box}) => box.scrollHeight > box.clientHeight + 1 &&
      getComputedStyle(box).overflowY !== "hidden") || points.at(-1);
    function remember() {
      for (const p of points) p.top = p.box.scrollTop;
      anchorY = anchor.getBoundingClientRect().top;
    }
    remember();
    function inside(event) {
      if (event.target === marginPanel.host || event.target.closest?.("aside,nav,[role=dialog]")) return false;
      const {box} = primary();
      return box === document.scrollingElement || box.contains(event.target);
    }
    function restore() {
      if (location.pathname !== path) return stop();
      if (!anchor.isConnected || points.some(p => !p.box.isConnected || !p.box.contains(anchor))) {
        attach();
        dirty = true;
      }
      if (dragging || performance.now() < manualUntil) return remember();
      // Once the answer has finished only trailing jumps down to the
      // response need suppressing. Allow upward navigation immediately.
      if (settling && points.some(p => p.box.scrollTop < p.top - 1)) return remember();
      for (const {box, top} of points) {
        if (Math.abs(box.scrollTop - top) > .5) move(box, top);
      }
      if (!dirty) return;
      dirty = false;
      // Preserve the text's actual position if the app also inserted a spacer,
      // changed vertical alignment or used a reverse-direction flex scroller.
      if (anchor !== document.body && anchor.getClientRects().length) {
        const dy = anchor.getBoundingClientRect().top - anchorY;
        if (Math.abs(dy) >= 1) {
          const p = primary();
          move(p.box, p.box.scrollTop + dy);
          p.top = p.box.scrollTop;
        }
      }
    }

    // ChatGPT can scroll in its own animation callback, after scroll events.
    // A contained probe lets us correct that *after* layout, before paint.
    // Sleep between bursts of activity and never force a stationary scroll.
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;contain:strict;pointer-events:none;top:0;left:0;height:1px";
    marginPanel.host.shadowRoot.append(probe);
    const afterLayout = new ResizeObserver(restore);
    afterLayout.observe(probe);
    let activeUntil;
    function beforePaint(now) {
      probe.style.width = probe.style.width === "1px" ? "2px" : "1px";
      frame = now < activeUntil ? requestAnimationFrame(beforePaint) : null;
    }
    function scheduleRestore() {
      dirty = true;
      activeUntil = performance.now() + 1100;
      if (!frame) frame = requestAnimationFrame(beforePaint);
    }

    function advance(p, amount) {
      restore();
      move(p.box, p.top + amount);
      remember();
    }
    window.addEventListener("wheel", event => {
      if (!inside(event) || event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const p = primary();
      for (let node = event.target; node && node !== p.box; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return;
      }
      if (!event.cancelable) {
        manualUntil = performance.now() + 55;
        return;
      }
      event.preventDefault();
      const unit = [1, 18, p.box.clientHeight][event.deltaMode] || 1;
      advance(p, event.deltaY * unit);
    }, { ...options, passive: false });
    window.addEventListener("pointerdown", event => {
      if (inside(event) && (points.some(p => event.target === p.box) || event.pointerType === "touch")) dragging = true;
    }, options);
    for (const type of ["pointerup", "pointercancel"]) {
      window.addEventListener(type, () => { if (dragging) remember(); dragging = false; }, options);
    }
    window.addEventListener("touchmove", event => {
      if (inside(event)) manualUntil = performance.now() + 120;
    }, options);
    window.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
      if (event.target.closest?.("input, textarea, [contenteditable], button, a, margin-study, [role=dialog]")) return;
      if (!inside(event) && event.target !== document.body) return;
      const p = primary();
      const page = p.box.clientHeight * 0.85;
      const steps = { ArrowDown: 40, ArrowUp: -40, PageUp: -page, PageDown: page, " ": page, Home: -p.top, End: p.box.scrollHeight };
      if (!Object.hasOwn(steps, event.key)) return;
      event.preventDefault();
      advance(p, steps[event.key]);
    }, options);
    const changes = new MutationObserver(scheduleRestore);
    changes.observe(document.body, { subtree: true, childList: true, characterData: true });
    document.addEventListener("scroll", restore, options);
    document.addEventListener("load", scheduleRestore, options);
    scheduleRestore();

    function stop() {
      clearTimeout(timeout);
      changes.disconnect();
      afterLayout.disconnect();
      probe.remove();
      controller.abort();
      cancelAnimationFrame(frame);
      if (holding?.stop === stop) holding = null;
    }
    holding = {
      remember, stop,
      release() {
        if (controller.signal.aborted) return;
        restore();
        settling = true;
        // ChatGPT sometimes runs a last scroll when it mounts reply actions or a figure.
        timeout = setTimeout(stop, 3000);
      }
    };
    return holding;
  }
  globalThis.marginReading = { selectedPassage, locate, mark, dock, jump, keepPlace, containerFor,
    remember: () => holding?.remember(), release: () => holding?.stop() };
})();
