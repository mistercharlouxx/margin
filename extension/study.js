(() => {
  const ui = marginPanel;
  const chat = marginChat;
  const reading = marginReading;
  let path = location.pathname;
  let selection;
  let clearSelectionTimer;
  let selecting = false;
  let passage;
  let pending;
  let lastReply = "";
  let offerLatest = false;
  let latestPreview;
  let latestTimer;
  let latestText = "";
  let latestSource;
  let needsIndex = true;
  const changes = new MutationObserver(records => {
    if (pending || passage || ui.panel.hidden || document.hidden || marginCharts.isLive()) return;
    let update = false;
    for (const r of records) {
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!el || el.closest(marginTimeline.outside)) continue;
      if (latestSource?.contains(el)) {
        update = true;
        if (marginTimeline.addsBoundary(r)) needsIndex = true;
        continue;
      }
      const root = latestSource?.closest(marginTimeline.region);
      if (root?.isConnected && !root.contains(el) && !el.contains(root)) continue;
      needsIndex = update = true;
      break;
    }
    if (update && !latestTimer) latestTimer = setTimeout(() => {
      latestTimer = null;
      syncLatest(needsIndex);
    }, 190);
  });

  function stopPreview() {
    changes.disconnect();
    clearTimeout(latestTimer);
    latestTimer = null;
  }

  function removePreview() {
    latestSource = null;
    if (!latestPreview) return;
    latestPreview.closest("section").remove();
    latestPreview = null;
    latestText = lastReply = "";
  }

  function syncLatest(reindex = true) {
    if (location.pathname !== path || pending || passage || ui.panel.hidden || offerLatest || marginCharts.isLive()) return;
    const source = reindex || !latestSource?.isConnected ? marginTranscript.latestNode() : latestSource;
    needsIndex = false;
    latestSource = source;
    const preview = marginTranscript.preview(source);
    const text = preview.text;
    if (!text) {
      if (latestPreview) {
        removePreview();
        refresh();
      }
      return;
    }
    if ((text === latestText || text === lastReply) &&
        !(latestPreview && marginCharts.changed(marginCharts.visuals(latestPreview), preview.visuals))) return;
    const first = !latestPreview;
    if (first) {
      latestPreview = ui.addTurn("");
      const label = latestPreview.closest("section").querySelector(".question");
      label.className = "fromChat";
      label.textContent = "Latest reply";
      ui.thread.scrollTop = latestPreview.offsetTop - ui.thread.offsetTop;
    }
    marginTranscript.display(latestPreview, preview);
    latestText = lastReply = text;
    if (first) refresh();
  }

  marginCharts.onRefresh = (element, text) => {
    if (element === latestPreview) latestText = text;
    if (element === ui.thread.querySelector("section:last-of-type .answer")) lastReply = text;
  };

  const voice = createStudyVoice({
    mic: ui.mic,
    read: ui.read,
    question: ui.question,
    getReply: () => lastReply,
    status: message => { ui.voiceInfo.textContent = message; },
    playback(state) {
      ui.player.hidden = !state;
      ui.playerName.textContent = state?.source || "";
      ui.playerCount.textContent = state && state.total > 1 ? state.index + " / " + state.total : "";
      ui.pause.setAttribute("aria-pressed", String(Boolean(state?.paused)));
      ui.pause.title = state?.paused ? "Resume" : "Pause";
      ui.pause.setAttribute("aria-label", ui.pause.title);
    },
    changed: refresh
  });
  const models = createMarginModels({
    button: ui.model, label: ui.modelLabel,
    status: message => { ui.modelInfo.textContent = message; }
  });
  const workspace = createMarginWorkspace(ui, (open, applyLayout) => {
    reading.dock(open, passage, applyLayout);
    reading.remember();
    positionAsk();
  });

  function setMode(useVoice) {
    if (useVoice === (ui.panel.dataset.mode === "voice")) return;
    voice.reset();
    ui.panel.dataset.mode = useVoice ? "voice" : "chat";
    ui.sideChat.setAttribute("aria-pressed", String(!useVoice));
    ui.voiceAssistant.setAttribute("aria-pressed", String(useVoice));
    ui.voiceBar.hidden = !useVoice;
    if (useVoice) ui.voiceBar.prepend(ui.mic);
    else ui.send.before(ui.mic);
    refresh();
    (useVoice ? ui.mic : ui.question).focus({ preventScroll: true });
  }
  ui.sideChat.addEventListener("click", () => setMode(false));
  ui.voiceAssistant.addEventListener("click", () => setMode(true));
  ui.model.addEventListener("click", models.open);

  function refresh() {
    const dictating = ui.mic.getAttribute("aria-busy") === "true";
    ui.send.disabled = Boolean(pending) || !ui.question.value.trim() || dictating;
    ui.clearQuote.disabled = Boolean(pending);
    ui.manualText.readOnly = Boolean(pending);
    ui.model.disabled = Boolean(pending) || dictating;
    ui.jump.hidden = ui.jump.disabled = !passage?.range;
    ui.source.toggleAttribute("data-empty", !passage);
    ui.read.hidden = !lastReply || Boolean(pending);
    ui.panel.toggleAttribute("data-busy", Boolean(pending));
    const hasTurns = Boolean(ui.thread.querySelector("section"));
    ui.showLatest.hidden = !offerLatest;
    ui.starters.hidden = !passage || hasTurns || Boolean(ui.question.value) || ui.panel.dataset.mode === "voice";
    const placeholder = hasTurns ? "Ask a follow-up…" : passage || ui.manualText.value.trim() ? "Ask about this passage…" : "Ask a question…";
    ui.question.placeholder = ui.panel.dataset.mode === "voice" ? "Review or type your question…" : placeholder;
    voice.refresh();
  }

  function endRequest() {
    offerLatest = false;
    clearTimeout(pending?.checkTimer);
    pending?.watch.stop();
    pending?.guard.release();
    pending = null;
    ui.stopWaiting.hidden = ui.prepared.hidden = true;
    ui.prepared.value = "";
    refresh();
  }

  function reset() {
    marginCharts.close(false);
    stopPreview();
    removePreview();
    offerLatest = false;
    endRequest();
    reading.release();
    ui.copyPrompt.hidden = true;
    voice.reset();
    models.reset();
    dismissPopup();
    workspace.hide();
    clearTimeout(clearSelectionTimer);
    selecting = false;
    passage = selection = null;
    ui.manualText.value = "";
    lastReply = "";
    ui.ask.hidden = ui.reopen.hidden = ui.panel.hidden = true;
    ui.quote.textContent = ui.question.value = ui.info.textContent = ui.modelInfo.textContent = "";
    ui.thread.replaceChildren(ui.starters, ui.read);
    refresh();
  }

  function checkPath() {
    if (location.pathname === path) return;
    path = location.pathname;
    reset();
  }
  window.navigation?.addEventListener("currententrychange", checkPath);
  window.addEventListener("popstate", checkPath);
  window.addEventListener("pagehide", reset);
  if (!window.navigation) setInterval(checkPath, 750);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || ui.panel.hidden) return;
    checkPath();
    syncLatest();
  });

  function positionAsk() {
    if (!selection || pending || selection.path !== location.pathname || !selection.root.isConnected) {
      ui.ask.hidden = true;
      return;
    }
    const rect = selection.range.getBoundingClientRect();
    ui.ask.hidden = rect.bottom <= 0 || rect.top >= innerHeight || !rect.width;
    if (ui.ask.hidden) return;
    const width = ui.ask.offsetWidth;
    const height = ui.ask.offsetHeight;
    const panel = ui.panel.getBoundingClientRect();
    const dock = ui.panel.hidden ? null : ui.panel.dataset.dock;
    const right = dock === "right" ? panel.left : innerWidth;
    const left = dock === "left" ? panel.right : 0;
    const bottom = dock === "bottom" ? panel.top : innerHeight;
    const x = Math.max(left + 8, Math.min(rect.right - width, right - width - 12));
    const below = rect.bottom + 10;
    const y = below + height > bottom - 16 ? Math.max(10, rect.top - height - 12) : below;
    ui.ask.style.left = x + "px";
    ui.ask.style.top = y + "px";
  }

  function forgetSelection() {
    clearTimeout(clearSelectionTimer);
    selection = null;
    ui.ask.hidden = true;
  }

  function captureSelection(final) {
    checkPath();
    if (pending || !ui.plotViewer.hidden) return;
    const current = reading.selectedPassage();
    if (!current) {
      if (!document.getSelection()?.isCollapsed) forgetSelection();
      else if (final && selection) positionAsk();
      return;
    }
    if (passage?.quote === current.quote && !ui.panel.hidden) {
      forgetSelection();
      return;
    }
    clearTimeout(clearSelectionTimer);
    selection = current;
    if (!final) return;
    // An empty, open sidebar can preview the first highlight immediately.
    // Don't steal focus, dismiss ChatGPT's menu or replace an existing thread.
    if (!ui.panel.hidden && !passage && !ui.manualText.value.trim() &&
        !ui.thread.querySelector("section:not(:has(.fromChat))") && !ui.mic.matches('[aria-busy=true]')) {
      attach(current, false);
      return;
    }
    positionAsk();
  }
  // Capture before the site's selection menu handles mouseup or takes focus.
  window.addEventListener("pointerdown", event => {
    if (event.target === ui.host || !ui.plotViewer.hidden || event.button !== 0) return;
    forgetSelection();
    selecting = true;
  }, true);
  window.addEventListener("pointercancel", () => { selecting = false; }, true);
  for (const type of ["pointerup", "mouseup"]) {
    window.addEventListener(type, event => {
      selecting = false;
      if (event.target !== ui.host && event.button === 0) captureSelection(true);
    }, true);
  }
  document.addEventListener("selectionchange", () => {
    if (selecting || document.activeElement === ui.host) return;
    if (!document.getSelection()?.isCollapsed) {
      captureSelection(!selecting);
    } else if (selection) {
      // Some menus clear the browser range while the shortcut is being pressed.
      clearTimeout(clearSelectionTimer);
      clearSelectionTimer = setTimeout(forgetSelection, 8000);
    }
  }, true);
  window.addEventListener("keyup", event => {
    if (event.target !== ui.host && event.key === "Shift") captureSelection(true);
  }, true);
  document.addEventListener("scroll", positionAsk, true);
  window.addEventListener("resize", positionAsk);
  ui.ask.addEventListener("mousedown", event => event.preventDefault());

  function open() {
    ui.reopen.hidden = true;
    if (!passage) showQuote(true);
    workspace.show();
    syncLatest();
    changes.observe(document.body, {subtree:true, childList:true, characterData:true});
    models.refresh();
    ui.question.focus({ preventScroll: true });
    refresh();
  }

  function showQuote(visible) {
    ui.quote.hidden = !visible;
    ui.fold.setAttribute("aria-expanded", String(visible));
    ui.fold.title = visible ? "Collapse passage" : "Expand passage";
  }
  ui.fold.addEventListener("click", () => showQuote(ui.quote.hidden));

  function attach(item, focus = true) {
    if (pending || !item?.quote || item.path !== location.pathname) return;
    offerLatest = false;
    if (focus) {
      voice.reset();
      dismissPopup();
      document.getSelection().removeAllRanges();
    }
    removePreview();
    if (item.quote !== passage?.quote) {
      ui.thread.replaceChildren(ui.starters, ui.read);
      lastReply = "";
    }
    passage = item;
    forgetSelection();
    ui.manualText.value = "";
    ui.quote.classList.toggle("rich", Boolean(item.formatted));
    if (item.formatted) ui.quote.replaceChildren(marginCharts.copy(item.formatted.fragment));
    else ui.quote.textContent = passage.quote;
    showQuote(true);
    ui.source.scrollTop = 0;
    ui.quote.scrollTop = 0;
    ui.info.textContent = ui.modelInfo.textContent = "";
    if (focus) open();
    else {
      reading.mark(reading.locate(passage));
      refresh();
    }
  }
  function ask() {
    checkPath();
    if (pending) return;
    const item = reading.selectedPassage() || selection;
    if (item) attach(item);
    else {
      if (ui.panel.hidden) open();
      if (!passage) {
        ui.info.textContent = "No selection found. Right-click highlighted text and choose “Ask Margin about this”, or paste it above.";
        ui.manualText.focus({ preventScroll: true });
      }
    }
  }
  ui.ask.addEventListener("click", ask);
  ui.manualText.addEventListener("input", () => {
    if (ui.info.textContent) ui.info.textContent = "";
    if (!passage && !ui.thread.querySelector("section")) {
      ui.question.placeholder = ui.manualText.value.trim() ? "Ask about this passage…" : "Ask a question…";
    }
  });
  ui.clearQuote.addEventListener("click", () => {
    if (pending) return;
    passage = null;
    forgetSelection();
    document.getSelection().removeAllRanges();
    reading.mark(null);
    ui.quote.classList.remove("rich");
    ui.quote.textContent = ui.info.textContent = "";
    syncLatest();
    refresh();
  });
  function close() {
    marginCharts.close(false);
    stopPreview();
    reading.release();
    dismissPopup();
    voice.reset();
    models.reset();
    ui.modelInfo.textContent = "";
    forgetSelection();
    ui.reopen.hidden = false;
    workspace.hide();
  }
  ui.close.addEventListener("click", close);
  ui.reopen.addEventListener("click", open);
  ui.jump.addEventListener("click", () => {
    if (reading.jump(passage)) reading.remember();
    else ui.info.textContent = "The original passage is no longer visible in this chat. Select it again.";
  });
  ui.starters.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || ui.question.value) return;
    ui.question.value = button.textContent.trim() + ".";
    ui.question.focus({ preventScroll: true });
    refresh();
  });
  ui.question.addEventListener("input", () => {
    // Keep the keystroke path local to the composer. Don't rewrite the
    // thread, voice controls or placeholder for every character.
    if (ui.modelInfo.textContent) ui.modelInfo.textContent = "";
    if (!pending) {
      offerLatest = false;
      if (!ui.copyPrompt.hidden) ui.copyPrompt.hidden = true;
      if (ui.info.textContent) ui.info.textContent = "";
    }
    const empty = !ui.question.value.trim();
    const disabled = Boolean(pending) || empty || ui.mic.matches('[aria-busy=true]');
    if (ui.send.disabled !== disabled) ui.send.disabled = disabled;
    if (passage && ui.panel.dataset.mode !== "voice") {
      const hide = !empty || !!ui.thread.querySelector("section");
      if (ui.starters.hidden !== hide) ui.starters.hidden = hide;
    }
  });
  for (const type of ["keydown","keyup","keypress","beforeinput","input","paste","copy","cut","compositionend"]) {
    ui.panel.addEventListener(type, event => event.stopPropagation());
  }

  function dismissPopup() {
    ui.layoutPopup.hidden = ui.help.hidden = ui.listenPopup.hidden = true;
    ui.listen.setAttribute("aria-expanded", "false");
    ui.layout.setAttribute("aria-expanded", "false");
    ui.shortcuts.setAttribute("aria-expanded", "false");
  }

  function togglePopup(button, popup) {
    const show = popup.hidden;
    dismissPopup();
    if (!show) return;
    popup.hidden = false;
    button.setAttribute("aria-expanded", "true");
    const focus = popup.querySelector("[aria-pressed=true]") || popup;
    focus.focus({ preventScroll: true });
  }
  ui.layout.addEventListener("click", () => togglePopup(ui.layout, ui.layoutPopup));
  ui.listen.addEventListener("click", () => {
    ui.readSelection.disabled = !passage?.quote && !ui.manualText.value.trim();
    togglePopup(ui.listen, ui.listenPopup);
  });
  function speak(button) {
    checkPath();
    if (ui.panel.hidden) return;
    dismissPopup();
    const sources = marginTranscript;
    const [label, text] =
      button === ui.readSelection ? ["Selected passage", passage?.formatted?.speech || passage?.quote || ui.manualText.value.trim()] :
      button === ui.wholeChat ? ["Whole conversation", sources.conversation(passage)] :
      button === ui.latestReply ? ["Latest reply", sources.latest()] :
      ["Full lesson", sources.lesson(passage)];
    ui.listen.focus({ preventScroll: true });
    if (!text) {
      ui.voiceInfo.textContent = "No readable text found. Select a passage in this conversation first.";
      return;
    }
    voice.play(text, label);
  }
  ui.listenPopup.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button) speak(button);
  });
  ui.pause.addEventListener("click", voice.togglePause);
  ui.stopReading.addEventListener("click", voice.stopReading);
  ui.shortcuts.addEventListener("click", () => togglePopup(ui.shortcuts, ui.help));
  ui.hideHelp.addEventListener("click", dismissPopup);
  ui.layoutPopup.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    dismissPopup();
    if (button === ui.resetSize) workspace.reset();
    else workspace.place(button.dataset.place);
    ui.layout.focus({ preventScroll: true });
  });
  document.addEventListener("pointerdown", event => {
    if (ui.help.hidden && ui.layoutPopup.hidden && ui.listenPopup.hidden) return;
    const path = event.composedPath();
    if (![ui.help, ui.layoutPopup, ui.layout, ui.shortcuts, ui.listenPopup, ui.listen].some(node => path.includes(node))) dismissPopup();
  }, true);

  const actions = {
    KeyA: ask,
    KeyM() {
      if (!ui.panel.hidden) return close();
      const current = reading.selectedPassage();
      if (!pending && !passage && !ui.manualText.value.trim() && current) attach(current);
      else open();
    },
    KeyK: () => ui.shortcuts.click(),
    KeyP: models.open,
    KeyQ: () => ui.question.focus({ preventScroll: true }),
    KeyJ: () => ui.jump.click(),
    KeyL: () => voice.isReading() ? voice.stopReading() : speak(ui.latestReply),
    KeyR: () => speak(ui.fullLesson),
    KeyV: voice.startShortcut,
    KeyS: () => setMode(ui.panel.dataset.mode !== "voice"),
    Digit1: () => workspace.place("left"),
    Digit2: () => workspace.place("right"),
    Digit3: () => workspace.place("bottom"),
    Digit4: () => workspace.place("float")
  };
  globalThis.chrome?.runtime?.onMessage?.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    checkPath();
    if (message.type === "toggle") actions.KeyM();
    if (message.type === "quote" && message.path === path && message.text?.trim()) {
      const current = reading.selectedPassage() || selection;
      const normalize = text => text.trim().replace(/\s+/gu, " ");
      const item = current && (normalize(current.quote) === normalize(message.text) || normalize(current.selectedText || "") === normalize(message.text))
        ? current : { path, quote: message.text.trim() };
      if (pending) {
        if (ui.panel.hidden) open();
        ui.modelInfo.textContent = "Wait for the current answer before attaching a new passage.";
      } else attach(item);
    }
    respond(true);
  });
  window.addEventListener("keydown", event => {
    if (!event.isTrusted || event.isComposing || event.defaultPrevented || !ui.plotViewer.hidden) return;
    checkPath();
    const target = event.composedPath()[0];
    if (event.key === "Escape" && !ui.panel.hidden) {
      if (workspace.dragging()) workspace.cancel();
      else if (!ui.layoutPopup.hidden || !ui.help.hidden || !ui.listenPopup.hidden) {
        dismissPopup();
        ui.question.focus({ preventScroll: true });
      } else if (event.target === ui.host) close();
      else return;
    } else if (target === ui.question && event.key === "Enter" &&
        (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      if (!event.repeat) send(event);
    } else {
      if (!event.altKey || !event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (!Object.hasOwn(actions, event.code)) return;
      if (event.code !== "KeyA" && target.closest?.("[role=dialog], [role=menu]")) return;
      const editingPage = event.target !== ui.host && target.closest?.("input, textarea, [contenteditable=true]");
      if (editingPage && !["KeyM", "KeyK", "KeyA"].includes(event.code)) return;
      if (ui.panel.hidden && !["KeyA", "KeyM", "KeyK", "KeyR"].includes(event.code)) return;
      if (!event.repeat) {
        if (["KeyK", "KeyR"].includes(event.code) && ui.panel.hidden) open();
        if (event.code !== "KeyK") dismissPopup();
        actions[event.code]();
      }
    }
    event.preventDefault();
    event.stopPropagation();
  }, true);
  window.addEventListener("keyup", event => {
    if (event.code === "KeyV" || event.key === "Alt" || event.key === "Shift") voice.endShortcut();
  }, true);

  // An explicit preview is also useful for questions posted before Margin
  // opened. Never present an unverified answer as a match for the draft.
  ui.showLatest.addEventListener("click", () => {
    checkPath();
    if (ui.panel.hidden || ui.showLatest.hidden) return;
    if (!pending) {
      offerLatest = false;
      syncLatest();
      refresh();
      return;
    }
    // Never detach from the pending question to display an older response.
    // A refresh should continue following the rest of a streaming table.
    const request = pending;
    request.watch.refresh();
    if (pending === request && offerLatest) {
      ui.info.textContent = "Still waiting for the answer to this question.";
    }
  });

  async function send(event, copyOnly = false) {
    if (!event.isTrusted) return;
    checkPath();
    const question = ui.question.value.trim();
    if (pending || !question || ui.send.disabled) return;
    offerLatest = false;
    ui.modelInfo.textContent = "";
    ui.copyPrompt.hidden = true;
    if (passage && passage.path !== path) return;
    let editor;
    try {
      if (!copyOnly) editor = chat.readyEditor();
    } catch (error) {
      ui.info.textContent = error.message;
      ui.copyPrompt.hidden = !error.manual;
      return;
    }
    voice.reset();
    const quote = passage?.quote || ui.manualText.value.trim();
    const prompt = quote ? "Selected passage:\n“" + quote + "”\n\nMy question:\n" + question : question;
    forgetSelection();
    const request = { guard: reading.keepPlace(passage) };
    const active = () => pending === request && location.pathname === path;
    let answer;

    function confirmed() {
      if (!active() || answer) return;
      offerLatest = false;
      ui.stopWaiting.hidden = ui.prepared.hidden = true;
      ui.prepared.value = "";
      if (quote && !passage) {
        passage = { path, quote };
        ui.quote.textContent = quote;
        ui.manualText.value = "";
        showQuote(true);
      }
      lastReply = "";
      removePreview();
      answer = ui.addTurn(question);
      if (ui.question.value.trim() === question) ui.question.value = "";
      ui.thread.scrollTop = ui.thread.scrollHeight;
      ui.info.textContent = "Waiting for ChatGPT…";
      refresh();
    }

    function update(preview) {
      offerLatest = false;
      ui.showLatest.hidden = true;
      ui.stopWaiting.hidden = true;
      const thread = ui.thread;
      const atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 42;
      marginTranscript.display(answer, preview);
      lastReply = preview.text;
      ui.info.textContent = "Answering…";
      if (atEnd) thread.scrollTop = thread.scrollHeight;
    }

    function finish(error) {
      if (!active()) return;
      if (error && answer && !answer.textContent) {
        answer.textContent = "Reply unavailable";
      }
      // The web composer sometimes returns an image status in the text slot.
      // Keep that status out of read-aloud and leave generated media in the chat.
      if (!error && answer && /^(creating (?:an )?image|image created)[.…]*$/i.test(lastReply.trim())) {
        lastReply = "";
        answer.dataset.notice = "";
        answer.textContent = "You can view ChatGPT’s image in the main conversation.";
      }
      ui.info.textContent = error || "";
      const thread = ui.thread;
      const atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 42;
      endRequest();
      if (atEnd) thread.scrollTop = thread.scrollHeight;
      if (!error && answer && lastReply && !ui.panel.hidden && ui.panel.dataset.mode === "voice" && !ui.read.disabled && !voice.isReading()) ui.read.click();
    }

    request.watch = chat.watchReply(prompt, active, update, finish, confirmed);
    pending = request;
    refresh();
    ui.info.textContent = "Sending…";
    try {
      const result = copyOnly ? "manual" : await chat.submit(editor, prompt, active);
      if (!result || !active()) return;
      if (result === "manual") {
        ui.stopWaiting.hidden = false;
        if (copyOnly) {
          try {
            await navigator.clipboard.writeText(prompt);
            if (!active()) return;
            ui.info.textContent = "Copied. Paste into ChatGPT’s main input and send. Margin will follow the reply.";
          } catch {
            if (!active()) return;
            ui.prepared.value = prompt;
            ui.prepared.hidden = false;
            ui.prepared.focus({ preventScroll: true });
            ui.prepared.select();
            ui.info.textContent = "Copy the selected prompt, paste into ChatGPT’s main input and send.";
          }
        } else {
          ui.info.textContent = "The prompt is ready in ChatGPT. Press Send there and Margin will follow the reply.";
        }
      } else {
        if (!ui.panel.hidden) ui.question.focus({ preventScroll: true });
        ui.info.textContent = "Checking the message in ChatGPT…";
        request.checkTimer = setTimeout(() => {
          if (!active() || answer?.textContent) return;
          offerLatest = true;
          ui.showLatest.hidden = ui.stopWaiting.hidden = false;
        }, 8000);
      }
      request.watch.start(result === "manual");
    } catch (error) {
      finish(error.message);
    }
  }
  ui.send.addEventListener("click", send);
  ui.copyPrompt.addEventListener("click", event => send(event, true));
  ui.stopWaiting.addEventListener("click", () => {
    endRequest();
    ui.info.textContent = "Stopped waiting. Check this conversation before sending again.";
  });
  refresh();
})();
