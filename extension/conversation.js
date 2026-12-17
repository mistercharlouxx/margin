(() => {
  // Desktop conversations and the lightweight web client expose different markers.
  const messages = [
    "[data-message-author-role]", "[data-message-role]", "[data-turn=assistant]", "[data-turn=user]",
    "[data-author-role]", "[data-testid^=conversation-turn-]", "[data-assistant-markdown]", "[data-user-message-copy]",
    "[data-role=user]", "[data-role=assistant]", "[data-testid=user-message]", "[data-testid=assistant-message]",
    "[data-message-id]", "[data-turn-id]", "main article", "[role=article]", "[data-message-content]"
  ].join(", ");
  const knownEditor = '#prompt-textarea, #mobile-composer-prompt, textarea[data-mobile-composer-prompt]';
  const editors = 'textarea, [contenteditable]:not([contenteditable=false]), [role=textbox]';
  const composer = '[data-type="unified-composer"], [data-testid="composer"], [data-composer], #composer, [data-slot="composer"]';
  const controls = 'button, [role=button], input[type=submit]';
  const stops = '[data-testid="stop-button"], [data-stop-generating], [aria-label^="Stop generating" i], [aria-label="Stop response" i], [aria-label="Stop streaming" i]';
  const outsideChat = 'aside, nav, [role=navigation], [role=dialog], [role=menu], [role=search], [inert], [hidden], [aria-hidden=true], [data-message-author-role], [data-message-role], [data-turn], [data-testid^="conversation-turn-"], [data-testid*="side-chat"], [data-testid*="sidechat"], [data-testid*="feedback"], [data-testid*="comment"]';
  function role(node) {
    const data = node.dataset;
    const explicit = data.messageAuthorRole || data.messageRole || data.authorRole || data.turn || data.role;
    if (explicit === "user" || explicit === "assistant") return explicit;
    if (data.testid === "user-message") return "user";
    if (data.testid === "assistant-message") return "assistant";
    const heading = node.querySelector(':scope > .sr-only, :scope > [data-message-author]');
    if (/^(you said|you|user):?$/i.test(heading?.textContent.trim())) return "user";
    if (/^(chatgpt said|chatgpt|assistant):?$/i.test(heading?.textContent.trim())) return "assistant";
    if (node.hasAttribute("data-user-message-copy") || node.querySelector("[data-user-message-copy]")) return "user";
    if (node.hasAttribute("data-assistant-markdown") || node.querySelector("[data-assistant-markdown],.markdown")) return "assistant";
    if (node.querySelector('[aria-label*="Good response" i], [aria-label*="Read aloud" i]')) return "assistant";
    if (node.querySelector(".whitespace-pre-wrap") && !node.querySelector("pre,table,.katex")) return "user";
  }
  const messageId = node => node.dataset.messageId || node.dataset.turnId || node.id;
  const normalize = s => s.replace(/[\s\u200b]+/gu, " ").trim();
  const visible = node => {
    const r = node.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(node).visibility !== "hidden";
  };
  const find = (selector, root = document) => Array.from(root.querySelectorAll(selector)).find(visible);
  const label = node => ["aria-label", "title", "placeholder", "aria-placeholder", "data-placeholder", "data-testid"]
    .map(name => node.getAttribute(name) || "").join(" ").trim();
  function isSend(button) {
    if (button.matches(stops) || button.closest('[role=menu], [hidden], [aria-hidden=true]')) return false;
    if (button.matches('[data-testid=send-button], [data-testid=composer-send-button], [data-testid=send-message-button], [data-composer-submit], [data-action=send]')) return true;
    return ["aria-label", "title", "data-tooltip", "data-state-label"].map(k => button.getAttribute(k))
      .concat(button.innerText).some(s => /^(?:send(?: message| prompt| to chatgpt)?|submit(?: prompt)?|enviar(?: mensaje)?|envoyer(?: le message)?)(?:\s*\([^)]*\))?$/i.test(s?.trim()));
  }
  function sendButton(scope) {
    const buttons = Array.from(scope.querySelectorAll(controls)).filter(visible);
    const sends = buttons.filter(isSend);
    if (sends.length) return sends.length === 1 ? sends[0] : null;
    const submits = buttons.filter(n => n.matches('[type=submit]') && !n.matches(stops) &&
      !/voice|microphone|dictat|audio|search|upload/i.test(label(n)));
    if (scope.matches("form") && submits.length === 1) return submits[0];
  }

  // Keep the search inside the editor's local controls. A different chat,
  // search dialog or feedback form may have a perfectly valid Send button.
  function composerScope(editor) {
    const form = editor.closest("form");
    if (form && !form.querySelector('[data-message-author-role], [data-message-role]')) return form;
    const box = editor.closest(composer);
    for (let n = editor.parentElement; n && !n.matches('main, [role=main], body, html'); n = n.parentElement) {
      if (n.querySelector('[data-message-author-role], [data-message-role], article, [data-turn]')) break;
      if (sendButton(n)) return n;
      if (n === box || n.matches("footer")) return n;
    }
    return box || editor.parentElement;
  }

  function candidates() {
    return Array.from(document.querySelectorAll(editors)).filter(node => {
      if (node.closest(outsideChat) || !visible(node)) return false;
      if (!(node instanceof HTMLTextAreaElement) && (!node.isContentEditable || node.parentElement?.isContentEditable)) return false;
      const rect = node.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) return false;
      const hint = label(node);
      if (/\b(search|feedback|comment|rename|title|find|filter)\b/i.test(hint)) return false;
      if (node.matches(knownEditor) || /chatgpt|composer|ask anything|send a message|message assistant/i.test(hint)) return true;
      if (node.closest(composer) || (node.closest('form, footer') && node.matches('.ProseMirror, [data-lexical-editor=true]'))) return true;
      // Some workspaces draw a separate placeholder on top of a nameless editor.
      if (rect.bottom < innerHeight * .55 || rect.width < 70) return false;
      for (let n = node.parentElement; n && n !== document.body && n.offsetHeight < innerHeight * .6; n = n.parentElement) {
        if (n.matches('article, main, [role=main]')) break;
        if (/work with chatgpt|ask chatgpt|message chatgpt|ask anything/i.test(n.innerText) ||
            n.querySelector('[aria-label*="voice" i], [aria-label*="dictat" i], [aria-label*="microphone" i], [aria-label*="model" i]') ||
            (n.matches('footer') && sendButton(n))) return true;
      }
      return false;
    });
  }

  function currentComposer() {
    const list = candidates();
    if (list.length === 1) return composerScope(list[0]);
  }

  function turns() {
    // A single turn can have role markers both on the wrapper and on its
    // children. Count it once, using the outermost identifiable message.
    const found = [];
    for (const node of document.querySelectorAll(messages)) {
      if (found.at(-1)?.contains(node) || node.closest('aside,nav,[role=dialog],[role=navigation],[data-testid*=side-chat],[hidden],[aria-hidden=true]')) continue;
      if (role(node)) found.push(node);
    }
    return found;
  }

  function editorText(editor) {
    return editor instanceof HTMLTextAreaElement ? editor.value : editor.innerText;
  }

  function fill(editor, prompt) {
    editor.focus({ preventScroll: true });
    if (document.activeElement !== editor || normalize(editorText(editor))) {
      throw new Error("ChatGPT’s input changed on focus. Check the main input before sending.");
    }
    if (editor instanceof HTMLTextAreaElement) {
      // Use the native setter so controlled inputs see the ensuing input event.
      const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      native.set.call(editor, prompt);
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: prompt }));
    } else {
      const selection = document.getSelection();
      selection.selectAllChildren(editor);
      // Editing through Chrome keeps contenteditable undo and ProseMirror state in sync.
      document.execCommand("insertText", false, prompt);
    }
  }

  function readyEditor() {
    if (find(stops)) throw new Error("Wait for ChatGPT to finish its current reply.");
    const inputs = candidates();
    if (inputs.length > 1) throw new Error("Close ChatGPT’s own side chat or extra editor before sending from Margin.");
    const editor = inputs[0];
    if (!editor) {
      const error = new Error("Margin couldn’t identify the input. Copy the prompt below, then paste and send it in this chat.");
      error.manual = true;
      throw error;
    }
    if (editor.disabled || editor.readOnly || editor.matches('[aria-disabled=true],[aria-readonly=true]')) {
      throw new Error("ChatGPT’s input is disabled. Wait until it’s ready.");
    }
    const form = composerScope(editor);
    const hasFiles = Array.from(form.querySelectorAll('input[type="file"]')).some(input => input.files?.length);
    const extras = form.querySelector('[data-testid="attachment"], [data-testid="remove-file"], [data-testid="composer-quoted-text"], [data-testid="file-thumbnail"], [data-testid="composer-reply"], button[aria-label="Remove file"]');
    if (normalize(editorText(editor)) || hasFiles || extras || editor.querySelector('img, [data-mention], [contenteditable=false]')) {
      throw new Error("Your ChatGPT composer has a draft or attachment. Save or clear it before sending here.");
    }
    return editor;
  }

  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function submit(editor, prompt, active) {
    fill(editor, prompt);
    for (let attempt = 0; attempt < 50; attempt++) {
      await delay(60);
      if (!active()) return false;
      if (!editor.isConnected || normalize(editorText(editor)) !== normalize(prompt)) {
        throw new Error("The composer changed. Check its text before trying again.");
      }
      if (find(stops)) throw new Error("ChatGPT is busy. Check the main composer.");
      const button = sendButton(composerScope(editor));
      if (button && !button.disabled && button.getAttribute("aria-disabled") !== "true") {
        button.click();
        return true;
      }
    }
    // Leave the verified draft in place and watch for a manual send.
    return "manual";
  }

  // Bind the stream to the posted question, even when the workspace has no
  // author attributes or keeps the same list rows between updates.
  function watchReply(prompt, active, update, finish, confirmed) {
    const transcript = marginTranscript;
    const tracker = transcript.follow(prompt);
    const before = turns();
    const previousIds = new Set(before.map(messageId).filter(Boolean));
    const previousNodes = new Set(before);
    const isNew = node => !previousNodes.has(node) && !previousIds.has(messageId(node));
    const expected = transcript.key(prompt);
    const samePrompt = node => {
      if (role(node) !== "user") return false;
      const value = transcript.textOf(node.querySelector("[data-user-message-copy]") || node);
      return transcript.key(value) === expected || transcript.key(value.replace(/^You said:\s*/i, "")) === expected;
    };
    const oldCopies = before.filter(samePrompt).length;
    let lastChange, timer, manual, matched = false, sawStop = false, output = "";

    function poll() {
      if (!active()) return;
      const all = turns();
      const echo = tracker.findEcho();
      let user = echo ? all.findIndex(node => role(node) === "user" &&
        (node.contains(echo) || echo.contains(node))) : -1;
      if (user < 0 && !echo) {
        const copies = all.filter(samePrompt);
        if (copies.length > oldCopies && isNew(copies.at(-1))) user = all.indexOf(copies.at(-1));
      }
      const now = performance.now();
      if (user >= 0 || echo) {
        if (!matched) {
          lastChange = now;
          matched = true;
          confirmed();
        }
        const following = user >= 0 ? all.slice(user + 1) : [];
        const nextUser = following.findIndex(node => role(node) === "user");
        const replies = following.slice(0, nextUser < 0 ? undefined : nextUser).filter(isNew);
        let reply = replies.at(-1);
        const fallback = !reply && tracker.following(echo || all[user]);
        if (fallback) reply = fallback.reply;
        if ((nextUser >= 0 || fallback?.conflict) && !reply) return finish("A different message followed your question. Check the conversation.");
        // The answer may live outside the prompt list. Require a fresh node
        // after the exact echo and never cross another user turn.
        if (!reply && nextUser < 0 && !fallback?.conflict) {
          const candidate = transcript.latestNode();
          const source = echo || all[user];
          if (candidate && isNew(candidate) && !candidate.contains(source) && !source.contains(candidate) &&
              (source.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING)) reply = candidate;
        }
        const text = fallback?.text || transcript.answer(reply);
        if (text && text !== output && !/^(?:thinking|working|loading|generating)[. …]*$/i.test(text)) {
          output = text;
          lastChange = now;
          update(output, reply);
        }
        const streaming = find(stops) || reply?.hasAttribute("data-message-streaming") ||
          reply?.querySelector(".result-streaming") || reply?.closest(".result-streaming");
        if (streaming) sawStop = true;
        if (output && (nextUser >= 0 || (!streaming && now - lastChange > (sawStop ? 850 : 3300)))) {
          return finish();
        }
      }
      if (now - lastChange > (matched ? 120000 : manual ? 90000 : 25000)) {
        return finish(matched
          ? "ChatGPT’s reply stopped updating. Check the conversation before sending again."
          : "Margin couldn’t match this question. Check the chat before resending.");
      }
      timer = setTimeout(poll, 120);
    }

    return {
      start(waitForUser) { manual = waitForUser; lastChange = performance.now(); poll(); },
      stop() { clearTimeout(timer); tracker.stop(); }
    };
  }

  globalThis.marginChat = { messages, messageId, role, turns, readyEditor, submit, watchReply, currentComposer };
})();
