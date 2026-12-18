(() => {
  const host = document.createElement("margin-study");
  // An extension refresh can leave an inert shadow tree in the old tab.
  for (const old of document.querySelectorAll("margin-study")) {
    if (old.shadowRoot?.getElementById("panel")) old.remove();
  }
  const shadow = host.attachShadow({ mode: "open" });
  const symbol = (drawing, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`;
  const logo = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1 3.7Q1 2.1 2.4 3l8.6 5v13.8l-4.1-2.4v-8.75L5 9.55v8.8L1 16zM13 8l8.6-5q1.4-.9 1.4.7V16l-4 2.35v-8.8l-1.9 1.1v8.75L13 21.8z"/></svg>';
  const close = symbol('<path d="m6 6 12 12M6 18 18 6"/>', 20);
  const arrow = symbol('<path d="M12 20V4m-7 7 7-7 7 7" stroke-width="2.4"/>', 20);
  const mic = symbol('<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 1 0 14 0m-7 7v4"/>');
  const speaker = symbol('<path d="M11 4 5 9H2v6h3l6 5zM15 9q3 3 0 6m3-9q6 6 0 12"/>', 16);
  const back = symbol('<path d="M20 5v7q0 3-3 3H4m5 5-5-5 5-5"/>', 16);

  const keyboard = symbol('<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M5.5 9h.1m3.1 0h.1m3.1 0h.1m3.1 0h.1m3.1 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M9 15h6"/>', 19);
  const bubble = symbol('<path d="M21 11.5c0 5-4 8.5-9 8.5-1.6 0-3-.3-4.3-.9L3 20.5l1.5-4.3A8 8 0 0 1 3 11.5C3 6.8 7 3 12 3s9 3.8 9 8.5Z"/><path d="M8 11.5h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.6"/>', 17);
  const wave = symbol('<path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 9v6" stroke-width="2.2"/>', 17);
  const insert = symbol('<path d="M5 19 18 6M6 6h12v12"/>', 16);
  const chevron = symbol('<path d="m6 9 6 6 6-6"/>', 14);
  const grip = symbol('<path d="M5 9h.1m6.9 0h.1m6.9 0h.1M5 15h.1m6.9 0h.1m6.9 0h.1" stroke-width="3.3"/>', 19);
  const layoutIcon = path => symbol('<rect x="2" y="4" width="20" height="16" rx="3"/><path d="' + path + '"/>', 19);
  const icons = {
    left: layoutIcon("M9 4v16"),
    right: layoutIcon("M15 4v16"),
    bottom: layoutIcon("M2 13h20"),
    float: layoutIcon("M11 10h8v7h-8z")
  };
  const mac = navigator.platform.startsWith("Mac");
  const alternate = mac ? "⌥" : "Alt";
  const shortcuts = [
    ["Ask about selection", "A"], ["Show or hide Margin", "M"],
    ["Switch chat or voice", "S"], ["Focus question", "Q"], ["Open model menu", "P"], ["Hold to talk", "V"],
    ["Send question", mac ? ["⌘", "Enter"] : ["Ctrl", "Enter"]],
    ["Read reply or stop", "L"], ["Read full lesson", "R"], ["Jump to passage", "J"],
    ["Dock left / right / below", "1–3"], ["Float", "4"],
    ["Show shortcuts", "K"], ["Dismiss", ["Esc"]]
  ];
  const keyRows = shortcuts.map(([action, key]) => {
    const keys = Array.isArray(key) ? key : [alternate, "Shift", key];
    return '<div class="keyRow"><span>' + action + '</span><span>' +
      keys.map(k => '<kbd>' + k + '</kbd>').join("") + '</span></div>';
  }).join("");

  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        /* ChatGPT can apply layout and clipping rules to the children of html.
           This transparent surface must never consume clicks in the lesson. */
        position: fixed !important; inset: 0 !important; margin: 0 !important;
        display: block !important; visibility: visible !important; opacity: 1 !important;
        width: auto !important; height: auto !important; transform: none !important;
        pointer-events: none !important; z-index: 2147483647 !important;
        overflow: visible !important; background: transparent !important;
        content-visibility: visible !important; clip-path: none !important;
        contain: none !important; filter: none !important;
        --page: var(--margin-page, #fff);
        --ink: var(--margin-ink, #0d0d0d);
        --surface: #fff;
        --subtle: #f1f1f1;
        --hover: #0000000c;
        --line: #0000001a;
        --border: #00000026;
        --grip: #c9c9c9;
        --muted: #656565;
        --reader: #393939;
        --button: #0d0d0d;
        --inverse: #fff;
        --paper: #fff;
        --flag: #e6be59;
        --shadow: 0 2px 6px #0000000a, 0 8px 26px #00000010;
        --danger: #be2424;
        color-scheme: light;
        color: var(--ink);
        font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        font-family: inherit;
        text-align: left;
        direction: ltr;
      }
      :host([data-theme=dark]) {
        color-scheme: dark;
        --ink: var(--margin-ink, #f3f3f3);
        --page: var(--margin-page, #212121);
        --surface: #303030;
        --subtle: #ffffff14;
        --hover: #ffffff17;
        --line: #ffffff21;
        --border: #ffffff30;
        --grip: #585858;
        --muted: #b6b6b6;
        --reader: #dedede;
        --button: #f5f5f5;
        --inverse: #111;
        --paper: #3e3e3e;
        --flag: #ba9640;
        --shadow: 0 2px 6px #0002, 0 8px 26px #0004;
        --danger: #ff8a86;
      }
      *, *::before, *::after { box-sizing: border-box }
      [hidden], :is(#info,#modelInfo,#voiceInfo):empty { display: none !important }
      button, textarea { font: inherit; color: inherit; margin: 0 }
      button {
        display: inline-flex; gap: 7px; align-items: center; justify-content: center;
        font-size: 14px; font-weight: 500; line-height: 1.35;
        border: 0; background: none; padding: 0; border-radius: 9px;
        cursor: pointer; user-select: none; transition: background-color .14s, color .14s;
      }
      button:hover:enabled { color: var(--ink); background: var(--hover) }
      button:active:enabled { opacity: .8 }
      :focus-visible { outline: 2px solid var(--ink); outline-offset: 2px }
      button:disabled { cursor: default; opacity: .48 }
      svg { flex: none; display: block }
      #ask, #panel, #reopen, #preview {
        position: fixed; z-index: 2147483645; pointer-events: auto;
      }
      #ask, #reopen {
        padding: 10px 15px; border-radius: 22px; font-size: 14px; gap: 8px;
        background: var(--surface); color: var(--ink); border: 1px solid var(--line); box-shadow: var(--shadow);
      }
      #ask:hover, #reopen:hover { color: var(--inverse); background: var(--button) }
      #ask svg { width: 18px; height: 18px }
      #reopen { right: 12px; bottom: 21%; padding: 10px }
      #panel {
        inset: auto; margin: 0; border: 0; padding: 0; overflow: visible; color: inherit;
        display: flex; flex-direction: column; isolation: isolate;
        --pad: 22px; --head: 60px;
        background: var(--page); container-type: size; overscroll-behavior: contain;
      }
      #panel::backdrop { pointer-events: none; background: transparent }
      #panel[data-dock=right] { border-left: 1px solid var(--line) }
      #panel[data-dock=left] { border-right: 1px solid var(--line) }
      #panel[data-dock=bottom] { border-top: 1px solid var(--line) }
      #panel[data-dock=float] {
        border: 1px solid var(--border); border-radius: 20px; box-shadow: var(--shadow);
      }
      #panel[data-moving] { opacity: .95 }
      #preview {
        border: 1px dashed var(--muted); background: var(--hover); pointer-events: none;
      }
      #resize {
        position: absolute; top: 50%; left: -8px; transform: translateY(-50%);
        width: 15px; height: 92%; z-index: 4; border-radius: 9px;
        cursor: ew-resize; touch-action: none; display: grid; place-items: center;
      }
      #resize::before {
        content: ""; width: 3px; height: 42px; border-radius: 3px;
        background: var(--grip); transition: background-color .14s;
      }
      #resize:is(:hover, :focus-visible, :active)::before { background: var(--muted) }
      #resize:focus-visible { outline: none }
      #resize:focus-visible::before { outline: 2px solid var(--ink); outline-offset: 3px }
      #panel[data-dock=left] #resize { left: auto; right: -8px }
      #panel[data-dock=bottom] #resize {
        transform: translateX(-50%); top: -8px; left: 50%; width: 92%; height: 15px; cursor: ns-resize;
      }
      #panel[data-dock=bottom] #resize::before { width: 42px; height: 3px }
      #panel[data-dock=float] #resize {
        top: auto; left: auto; right: 0; bottom: 0; transform: none;
        width: 26px; height: 26px; cursor: nwse-resize;
      }
      #panel[data-dock=float] #resize::before { height: 12px; transform: rotate(45deg); width: 3px }
      header, .bar, .tools, #drag, .menuHead, .keyRow, .places { display: flex; align-items: center }
      header { flex: none; height: var(--head); padding: 0 calc(var(--pad) - 8px) 0 var(--pad); gap: 3px }
      #drag { gap: 8px; flex: 1; user-select: none; touch-action: none; cursor: grab; min-width: 0; height: 100% }
      #drag:active { cursor: grabbing }
      .mark { display: grid; place-items: center; flex: none }
      h1 { margin: 0; font-size: 19px; font-weight: 625; letter-spacing: -.65px; line-height: 1.15 }
      .grip { opacity: 0; margin: 0 auto; transition: opacity .15s }
      #drag:hover .grip, #drag:active .grip { opacity: .42 }
      header button, #hideHelp { width: 34px; height: 34px; color: var(--reader) }
      header button[aria-expanded=true] { background: var(--hover); color: var(--ink) }
      #listen { width: auto; padding: 0 9px; gap: 6px; font-size: 13px }
      #listenPopup { width: min(282px, 100% - 24px); padding: 8px }
      #listenPopup .menuHead { font-size: 13px; padding: 6px 10px 3px; color: var(--muted) }
      #listenPopup button { width: 100%; justify-content: flex-start; padding: 10px; gap: 12px }
      #listenPopup button svg { color: var(--reader) }
      #listenPopup small { margin-left: auto; color: var(--muted); font-size: 12px; font-weight: 400 }
      #player {
        display: flex; align-items: center; gap: 5px; background: var(--subtle);
        margin-bottom: 9px; padding: 5px 7px 5px 14px; border-radius: 22px; font-size: 13px;
      }
      #player button { border-radius: 50%; width: 30px; height: 30px; flex: none }
      #playerName { font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1 }
      #playerCount { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums }
      #pause[aria-pressed=false] svg:last-child, #pause[aria-pressed=true] svg:first-child { display: none }
      @container (max-width: 339px) { #listen span, .grip { display: none } }
      @container (max-height: 490px) { #player { margin-bottom: 4px; padding-block: 1px } }
      .modes {
        display: flex; position: relative; isolation: isolate; flex: none; border-radius: 24px;
        padding: 4px; background: var(--subtle); margin: 2px var(--pad) 0;
      }
      .modes::before {
        content: ""; position: absolute; z-index: -1; top: 4px; bottom: 4px; left: 4px;
        width: calc(50% - 4px); border-radius: inherit; background: var(--paper);
        box-shadow: 0 1px 3px #00000015, 0 0 0 1px #00000006;
        transition: transform .18s cubic-bezier(.22,.7,.25,1);
      }
      [data-mode=voice] .modes::before { transform: translateX(100%) }
      .modes button {
        flex: 1; padding: 8px 3px; border-radius: inherit; color: var(--muted); gap: 7px;
        font-size: 13.5px; white-space: nowrap;
      }
      .modes button:hover:enabled { background: none }
      .modes [aria-pressed=true] { color: var(--ink); font-weight: 600 }
      .popup {
        position: absolute; z-index: 5; top: calc(var(--head) - 6px); right: 12px;
        padding: 12px 16px; width: min(340px, 100% - 24px);
        background: var(--surface); max-height: calc(100% - var(--head) - 6px);
        overflow-y: auto; overscroll-behavior: contain; border-radius: 18px;
        box-shadow: var(--shadow); border: 1px solid var(--line);
      }
      .menuHead { justify-content: space-between; font-size: 15px; font-weight: 600; margin-bottom: 5px }
      .places { gap: 6px; margin: 14px 0 10px }
      .places button { border: 1px solid var(--line); padding: 10px 2px; flex: 1; flex-direction: column; font-size: 12px }
      .places button[aria-pressed=true] { border-color: var(--ink); background: var(--subtle) }
      #resetSize { padding: 5px 8px; margin-left: -8px; font-size: 13px }
      .keyRow { justify-content: space-between; gap: 5px; padding: 7px 0; font-size: 13px }
      .keyRow span:last-child { white-space: nowrap }
      kbd {
        display: inline-block; font: inherit; font-size: 12px; padding: 0 5px; margin-left: 3px;
        border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 5px;
      }
      .source { flex: none; margin: 22px calc(var(--pad) - 7px) 0; padding-inline: 7px; min-width: 0 }
      .bar { justify-content: space-between; gap: 4px }
      .label { font-size: 13px; font-weight: 600; gap: 5px; padding: 5px 6px; margin-left: -6px }
      .label svg { color: var(--muted); transition: transform .14s }
      .label[aria-expanded=false] svg { transform: rotate(-90deg) }
      #jump { gap: 4px; font-size: 12.5px; color: var(--muted); padding: 5px 7px; margin-right: -7px }
      #quote, #thread, textarea, .source, .popup { scrollbar-width: thin; overscroll-behavior: contain }
      #quote {
        color: var(--reader); margin: 9px 0 0; padding: 0 0 0 14px; border-left: 3px solid var(--flag);
        font-size: 15px; line-height: 1.55; max-height: min(22cqh, 240px);
        overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere;
      }
      #source[data-empty] .bar { display: none }
      #source[data-empty] #quote { display: none }
      #source:not([data-empty]) #manual { display: none }
      #manual { color: var(--muted); font-size: 13px; display: block; overflow: auto }
      #manualText {
        margin-top: 7px; padding: 8px 10px; font-size: 14px; max-height: 12cqh;
        background: var(--subtle); border-radius: 10px; min-height: 38px;
      }
      #manualText:focus { box-shadow: inset 0 0 0 1px var(--muted) }
      #clearQuote { flex: none; width: 26px; height: 26px; color: var(--muted) }
      #jump { margin-left: auto }
      @container (max-width: 370px) {
        #jump svg { display: none }
        #jump, #fold { font-size: 12px; padding-inline: 3px; margin-right: 0 }
      }
      #thread {
        display: flex; flex-direction: column; flex: 1; min-height: 0; padding: 0 var(--pad) 16px; overflow-y: auto;
        overflow-wrap: anywhere; scroll-padding-block: 14px;
      }
      #thread > * { flex: none }
      #thread:focus-visible { outline-offset: -3px }
      .starters { display: grid; gap: 2px; margin: auto -9px 0; padding-top: 20px }
      .starters button {
        justify-content: space-between; padding: 10px; text-align: left; font-weight: 400;
        font-size: 14px; color: var(--reader); border-radius: 11px;
      }
      .starters svg { color: var(--muted) }
      section { margin: 26px 0 0 }
      .question {
        background: var(--subtle); color: var(--ink); padding: 11px 16px; border-radius: 21px; font-size: 15px;
        width: fit-content; max-width: 88%; margin-left: auto; white-space: pre-wrap; line-height: 1.5;
      }
      .response { margin-top: 22px }
      .answer { font-size: 16px; line-height: 1.55; white-space: pre-wrap }
      .rich, #quote.rich { white-space: normal; min-width: 0; overflow-wrap: anywhere }
      #thread section, .response { min-width: 0; max-width: 100% }
      .rich :is(h1,h2,h3,h4,h5,h6) { font-size: 1.08em; line-height: 1.3; margin: 1.15em 0 .45em; letter-spacing: -.025em }
      .rich :is(p,pre,ul,ol,dl,blockquote,figure,.tableScroll) { margin: .72em 0 }
      .rich :is(ul,ol) { padding-inline-start: 1.45em }
      .rich li { margin-block: .22em }
      .rich blockquote { color: var(--reader); border-left: 2px solid var(--border); padding-inline-start: 12px }
      .rich code { font: .9em/1.5 ui-monospace, Consolas, monospace; background: var(--subtle); border-radius: 4px; padding: 2px 4px }
      .rich pre, .rich .tableScroll { overflow: auto; max-width: 100%; border: 1px solid var(--line); border-radius: 10px }
      .rich pre { padding: .8em; background: var(--subtle); white-space: pre; font-size: .94em }
      .rich pre code { padding: 0 }
      .rich .tableScroll { scrollbar-width: thin; overscroll-behavior-inline: contain }
      .rich table { border-collapse: collapse; width: 100%; font-size: .9em; line-height: 1.4; overflow-wrap: normal; font-variant-numeric: tabular-nums }
      .rich caption { padding: .6em .7em; text-align: start; font-weight: 600 }
      .rich th, .rich td { text-align: start; padding: .6em .7em; vertical-align: middle; border-bottom: 1px solid var(--line) }
      .rich :is(th,td) > p { margin-block: .2em }
      .rich th { font-weight: 600; background: var(--subtle) }
      .rich tr:last-child td { border-bottom: 0 }
      .rich .media, .rich figcaption { display: block; font-size: .9em; line-height: 1.45; color: var(--reader); margin-block: .5em }
      .rich .media { background: var(--subtle); border-radius: 10px; padding: 9px 12px }
      .rich .media:has(img) { display: flex; align-items: center; gap: 12px }
      .rich .media img { flex: none; width: min(28%, 96px); max-height: 96px; object-fit: contain; border-radius: 6px }
      .rich figure .media:has(img) { flex-direction: column; align-items: start; gap: 7px }
      .rich figure .media img { width: auto; max-width: 100%; max-height: 270px }
      .plotExpand, .plotNative {
        display: block; width: 100%; max-width: 100%; margin: .75em 0; overflow: hidden;
        color: var(--reader); border: 1px solid var(--line); border-radius: 12px; cursor: zoom-in;
      }
      .plotPreview { display: block; width: 100%; height: auto }
      .plotNative { cursor: pointer }
      .plotNative > .equation { margin: 12px auto !important; font-size: 17px }
      .plotExpand span, .plotNative > span:last-child {
        display: block; padding: 7px 10px; text-align: center; background: var(--subtle);
        color: var(--reader); font-size: 13px;
      }
      .plotExpand span::after, .plotNative > span:last-child::after {
        content: ""; display: inline-block; margin: 0 0 1px 5px;
        width: 6px; height: 6px; border-top: 1.5px solid; border-right: 1.5px solid; transform: rotate(45deg);
      }
      #plotViewer {
        position: fixed; inset: 0; padding: 0; margin: 0; border: 0; color: inherit;
        width: 100vw; height: 100dvh; display: grid; place-items: center;
        background: #0009; z-index: 2147483647; pointer-events: auto; overscroll-behavior: contain;
      }
      #plotViewer::backdrop { pointer-events: none; background: transparent }
      .plotDialog {
        display: grid; grid-template-rows: auto minmax(0,1fr); overflow: hidden;
        width: min(96vw, 1060px); height: min(93dvh, 840px); background: var(--page);
        border: 1px solid var(--border); border-radius: 18px; box-shadow: var(--shadow);
      }
      .plotTools { display: flex; padding: 10px 12px; align-items: center; gap: 5px }
      .plotTools strong { margin: 0 auto 0 6px; font-size: 15px }
      .plotTools button { min-width: 34px; min-height: 34px; padding: 5px }
      #plotLive { background: var(--button); color: var(--inverse); border-radius: 20px; padding-inline: 14px }
      #plotStage {
        display: grid; grid-template: 100% / 100%; place-items: center;
        margin: 0 12px 12px; overflow: auto; overscroll-behavior: contain;
      }
      #plotStage > :is(img,canvas) { width: 100%; height: 100%; object-fit: contain; cursor: zoom-in }
      #plotStage[data-zoom] > :is(img,canvas) { place-self: start; width: 200%; height: 200%; cursor: zoom-out }
      .rich .equation { display: inline-block; vertical-align: middle; max-width: 100%; overflow-x: auto; white-space: nowrap; padding-block: .15em; scrollbar-width: thin }
      .rich .equation.display { display: block; text-align: center; padding: .6em 0 }
      .rich td .equation, .rich th .equation { overflow: visible; max-width: none }
      .rich math { font-size: 1.08em; color: inherit }
      .rich :first-child { margin-block-start: 0 }
      .rich :last-child { margin-block-end: 0 }
      .answer[data-notice] { color: var(--muted); font-size: 14px }
      #panel[data-busy] section:last-of-type .answer::after {
        content: ""; display: inline-block; vertical-align: middle; margin-left: 4px;
        width: 9px; height: 9px; background: var(--ink); border-radius: 50%;
      }
      #read { align-self: flex-start; padding: 7px 9px; margin: 8px 0 0 -9px; color: var(--muted); font-size: 13px }
      #read[aria-pressed=true] span { display: none }
      #read[aria-pressed=true]::after { content: "Stop reading" }
      footer { padding: 8px calc(var(--pad) - 4px) 14px; flex: none; min-width: 0 }
      #voiceInfo, #modelInfo, #info {
        color: var(--muted); font-size: 13px; margin: 0 5px 8px; max-height: 5em; overflow-y: auto;
      }
      #copyPrompt, #stopWaiting, #showLatest { background: var(--subtle); padding: 7px 12px; margin: 0 4px 9px; font-size: 13px }
      .fromChat { color: var(--muted); font-size: 13px; font-weight: 500 }
      .fromChat + .response { margin-top: 8px }
      #prepared { padding: 6px 9px; margin-bottom: 6px; background: var(--subtle); font-size: 13px }
      .composer {
        background: var(--surface); padding: 14px 10px 10px; border-radius: 26px;
        border: 1px solid var(--border); box-shadow: 0 3px 10px #0000000b, 0 1px 3px #00000008;
      }
      .composer:focus-within { border-color: var(--grip) }
      textarea {
        display: block; padding: 0 7px; width: 100%; background: transparent;
        outline: none !important; border: 0; resize: none; min-height: 27px; max-height: 14cqh;
        field-sizing: content; overflow: auto; caret-color: var(--ink); font-size: 16px; line-height: 1.5;
      }
      textarea::placeholder { color: var(--muted); opacity: 1 }
      .tools { gap: 5px; margin-top: 8px }
      #model { padding: 8px 9px; border-radius: 18px; gap: 5px; min-width: 0; margin-right: auto }
      #modelLabel { overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
      #model svg { color: var(--muted) }
      #mic, #send { width: 36px; height: 36px; border-radius: 50%; flex: none }
      #mic { touch-action: none }
      #mic svg { width: 20px; height: 20px }
      #mic[aria-pressed=true] { color: var(--danger); background: var(--subtle) }
      #send, #voiceBar #mic { background: var(--button); color: var(--inverse) }
      #send:enabled:hover, #voiceBar #mic:hover { background: var(--button); color: var(--inverse); opacity: .84 }
      #send:disabled { opacity: .22 }
      .hint { margin: 10px 0 0; color: var(--muted); font-size: 12px; text-align: center }
      #voiceBar {
        display: flex; align-items: center; gap: 12px; position: relative; margin: 0 4px 13px;
        padding: 0 2px 13px; border-bottom: 1px solid var(--line);
      }
      #voiceBar #mic { width: 43px; height: 43px }
      #voiceBar #mic::before { content: ""; position: absolute; inset: 0; border-radius: 14px }
      #voiceBar #mic[aria-pressed=true] { color: var(--inverse); background: var(--danger) }
      #voiceBar strong { font-size: 14px; font-weight: 600; display: block }
      #voiceBar small { display: block; font-size: 12px; color: var(--muted) }
      #voiceBar b { display: none; font-weight: 600 }
      #mic[aria-pressed=true] + div strong span { display: none }
      #mic[aria-pressed=true] + div strong b { display: inline }
      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after { transition: none !important }
      }
      @container (max-width: 390px) {
        header, .modes, .source, #thread, footer { --pad: 16px }
        .modes button { font-size: 13px }
        .grip { display: none }
        #quote, .question, .answer { font-size: 15px }
      }
      @container (max-height: 700px) {
        header { height: 49px }
        .modes button { padding: 5px 3px }
        .source { margin-top: 12px }
        #quote { font-size: 14px; max-height: 15cqh; margin-top: 5px }
        .composer { padding: 9px; border-radius: 22px }
        textarea { min-height: 25px; max-height: 8cqh; font-size: 15px }
        footer { padding: 5px var(--pad) 10px }
        .hint { margin: 6px 0 0 }
        section { margin-top: 17px }
        .response { margin-top: 14px }
        #voiceBar { padding-bottom: 8px; margin-bottom: 6px }
        #voiceBar #mic { width: 35px; height: 35px }
        #voiceBar small { display: none }
        #info, #modelInfo, #voiceInfo { margin-bottom: 5px; font-size: 12px }
      }
      @container (max-height: 545px) {
        #quote { max-height: 10cqh }
        .hint { display: none }
        .tools { margin-top: 4px }
        #voiceBar { border: 0; margin-bottom: 2px }
        #panel:not([data-dock=bottom]) .source { margin-top: 5px }
      }
      #panel[data-dock=bottom] {
        --head: 50px; --pad: 18px;
        display: grid; grid-template: auto auto minmax(0, 1fr) auto / minmax(330px, 36%) minmax(0,1fr);
      }
      #panel[data-dock=bottom] header { grid-column: 1 / -1 }
      #panel[data-dock=bottom] .modes { grid-column: 1; grid-row: 2; margin-top: 0 }
      #panel[data-dock=bottom] .modes button { padding: 5px 2px }
      #panel[data-dock=bottom] #thread {
        grid-column: 2; grid-row: 2 / 5; min-width: 0; border-left: 1px solid var(--line);
        padding: 0 clamp(16px,4vw,70px) 12px;
      }
      #panel[data-dock=bottom] #voiceBar { padding: 0; margin-bottom: 6px; border: none }
      #panel[data-dock=bottom] #voiceBar #mic { width: 32px; height: 32px }
      #panel[data-dock=bottom] #voiceBar #mic svg { width: 17px; height: 17px }
      #panel[data-dock=bottom] #voiceBar strong { font-size: 13px }
      #panel[data-dock=bottom] section:first-of-type { margin-top: 0 }
      #panel[data-dock=bottom] .source { display: flex; flex-direction: column; min-height: 0; margin-top: 9px }
      #panel[data-dock=bottom] #quote { max-height: none; min-height: 0 }
      #panel[data-dock=bottom] footer { grid-column: 1 }
      #panel[data-dock=bottom] textarea { min-height: 24px; max-height: 9cqh }
      #panel[data-dock=bottom] .hint { display: none }
      #panel[data-dock=bottom] .starters { max-width: 410px; width: 100%; margin: auto; padding: 0 }
      @media (max-width: 860px) {
        #drag { cursor: default }
        .grip { display: none }
        #panel[data-dock=bottom] { --pad: 14px; grid-template-columns: minmax(290px, 43%) minmax(0, 1fr) }
        #quote { font-size: 14px }
        .label, #jump { font-size: 12px }
        .answer, .question { font-size: 14px }
      }
      @media (max-width: 610px) {
        #panel[data-dock=bottom] {
          display: flex; flex-direction: column; --pad: 14px; --head: 44px;
        }
        #panel[data-dock=bottom] header { height: var(--head) }
        #panel[data-dock=bottom] .source { flex: none; margin-top: 5px }
        #panel[data-dock=bottom] #quote { max-height: 13cqh; margin-top: 1px; line-height: 1.4; padding-left: 9px }
        #panel[data-dock=bottom] #thread { border: 0; padding: 6px var(--pad) }
        #panel[data-dock=bottom] footer { padding: 4px var(--pad) 8px }
        #panel[data-dock=bottom] .composer { padding: 6px 8px }
        #panel[data-dock=bottom] #voiceBar { margin: 0 0 2px; gap: 7px }
        #panel[data-dock=bottom] #voiceBar #mic { width: 26px; height: 26px }
        #panel[data-dock=bottom] #mic, #panel[data-dock=bottom] #send { width: 32px; height: 32px }
        #panel[data-dock=bottom] #model { padding: 5px 8px }
        #panel[data-dock=bottom] #info, #panel[data-dock=bottom] #modelInfo,
        #panel[data-dock=bottom] #voiceInfo { max-height: 2.9em }
        .starters button { padding: 6px 4px }
        .modes button { font-size: 12.5px; gap: 5px }
        .keyRow { font-size: 12px }
        kbd { font-size: 11px; padding: 0 3px }
      }
      @container (max-height: 355px) {
        #panel[data-dock=bottom] #voiceBar { margin: 0 0 4px; gap: 6px }
        #panel[data-dock=bottom] .composer { padding: 6px 10px }
        #panel[data-dock=bottom] textarea { min-height: 23px; max-height: 23px }
      }
    </style>
    <button id="ask" hidden title="Ask about this (${alternate}+Shift+A)">${logo} Ask Margin</button>
    <button id="reopen" hidden aria-label="Reopen study sidebar" title="Reopen Margin (${alternate}+Shift+M)">${logo}</button>
    <div id="preview" hidden></div>
    <aside id="panel" hidden aria-label="Margin study sidebar" data-mode="chat">
      <div id="resize" tabindex="0" role="separator" aria-label="Resize study panel" title="Drag to resize · Double-click for default size"></div>
      <header>
        <div id="drag" title="Drag to float or dock">
          <span class="mark">${logo}</span><h1>Margin</h1><span class="grip">${grip}</span>
        </div>
        <button id="listen" aria-label="Listen" title="Read aloud" aria-controls="listenPopup" aria-expanded="false">${speaker}<span>Listen</span></button>
        <button id="shortcuts" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (${alternate}+Shift+K)" aria-controls="help" aria-expanded="false">${keyboard}</button>
        <button id="layout" aria-label="Arrange workspace" title="Arrange workspace" aria-controls="layoutPopup" aria-expanded="false">${icons.right}</button>
        <button id="close" aria-label="Close sidebar" title="Close sidebar (Esc)">${close}</button>
      </header>
      <div class="modes" role="group" aria-label="Study mode">
        <button id="sideChat" aria-pressed="true">${bubble} Side chat</button>
        <button id="voiceAssistant" aria-pressed="false">${wave} Voice assistant</button>
      </div>
      <div id="listenPopup" class="popup" tabindex="-1" role="group" aria-label="Read aloud" hidden>
        <div class="menuHead">Read aloud</div>
        <button id="fullLesson" title="Read the whole response containing your passage, or the one in view">
          ${symbol('<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>')}Full lesson
          <small>${alternate} Shift R</small>
        </button>
        <button id="readSelection">${symbol('<path d="M9 5H3v7h6V5zm0 7c0 3-2 6-5 7m17-14h-6v7h6V5zm0 7c0 3-2 6-5 7"/>')}Selected passage</button>
        <button id="latestReply">${bubble}Latest reply<small>${alternate} Shift L</small></button>
        <button id="wholeChat" title="Read all the messages loaded in this conversation">${symbol('<path d="M7 5h14M7 12h14M7 19h14M3 5h.1M3 12h.1M3 19h.1"/>')}Whole conversation</button>
      </div>
      <div id="layoutPopup" class="popup" role="group" aria-label="Arrange workspace" hidden>
        <div class="menuHead">Panel position</div>
        <div class="places">
          <button data-place="left">${icons.left}Left</button>
          <button data-place="right">${icons.right}Right</button>
          <button data-place="bottom">${icons.bottom}Bottom</button>
          <button data-place="float">${icons.float}Float</button>
        </div>
        <button id="resetSize">Reset layout</button>
      </div>
      <div id="help" class="popup" tabindex="-1" role="region" aria-label="Keyboard shortcuts" hidden>
        <div class="menuHead">Keyboard shortcuts<button id="hideHelp" aria-label="Hide shortcuts">${close}</button></div>
        ${keyRows}
      </div>
      <div class="source" id="source">
        <label id="manual">Highlight a passage or ask a question on its own.
          <textarea id="manualText" rows="1" dir="auto" aria-label="Optional passage" placeholder="Paste a passage here (optional)"></textarea>
        </label>
        <div class="bar">
          <button id="fold" class="label" aria-controls="quote" aria-expanded="true" title="Collapse passage">Selected passage ${chevron}</button>
          <button id="jump" title="Jump to passage (${alternate}+Shift+J)">${back} Jump to passage</button>
          <button id="clearQuote" title="Remove passage" aria-label="Remove passage">${close}</button>
        </div>
        <blockquote id="quote" dir="auto" tabindex="0"></blockquote>
      </div>
      <div id="thread" role="region" aria-label="Questions and answers" tabindex="0">
        <div id="starters" class="starters" role="group" aria-label="Question shortcuts" hidden>
          <button>Explain this more simply ${insert}</button>
          <button>Give me a real-world example ${insert}</button>
          <button>Walk me through this step by step ${insert}</button>
        </div>
        <button id="read" hidden>${speaker}<span>Read aloud</span></button>
      </div>
      <footer>
        <div id="info" role="status"></div>
        <button id="showLatest" hidden title="Show the latest reply from this tab without sending a question">${bubble} Show latest reply</button>
        <button id="copyPrompt" hidden>Copy prompt &amp; follow reply</button>
        <textarea id="prepared" hidden readonly rows="2" aria-label="Prepared prompt to copy"></textarea>
        <button id="stopWaiting" hidden>Stop waiting</button>
        <div id="modelInfo" role="status"></div>
        <div id="voiceInfo" role="status"></div>
        <div id="player" aria-label="Read aloud controls" role="group" hidden>
          <span id="playerName"></span><span id="playerCount"></span>
          <button id="pause" aria-label="Pause" aria-pressed="false">
            ${symbol('<path d="M8 5v14m8-14v14" stroke-width="3"/>',16)}
            ${symbol('<path d="M6 4v16l13-8z" fill="currentColor"/>',16)}
          </button>
          <button id="stopReading" title="Stop reading" aria-label="Stop reading">${symbol('<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',15)}</button>
        </div>
        <div class="composer">
          <div id="voiceBar" hidden>
            <div><strong><span>Hold to talk</span><b>Release to finish</b></strong><small>Review before sending. Replies play aloud.</small></div>
          </div>
          <textarea id="question" aria-label="Your question" aria-describedby="hint" rows="1" dir="auto"></textarea>
          <div class="tools">
            <button id="model" aria-label="Select model" aria-keyshortcuts="Alt+Shift+P"><span id="modelLabel">This chat’s model</span>${chevron}</button>
            <button id="mic" type="button">${mic}</button>
            <button id="send" aria-label="Send" title="Send (${mac ? '⌘' : 'Ctrl'}+Enter)">${arrow}</button>
          </div>
        </div>
        <p id="hint" class="hint">Questions appear in this conversation</p>
      </footer>
    </aside>
    <div id="plotViewer" hidden role="dialog" aria-label="Enlarged preview">
      <div class="plotDialog">
        <div class="plotTools">
          <strong id="plotTitle">Preview</strong>
          <button id="plotZoom" aria-label="Zoom in" aria-pressed="false">2×</button>
          <button id="plotLive" hidden>Open live chart</button>
          <button id="plotClose" title="Close (Esc)" aria-label="Close preview">${close}</button>
        </div>
        <div id="plotStage"></div>
      </div>
    </div>
  `;

  const mount = () => {
    if (!host.isConnected && globalThis.marginPanel?.host === host) {
      document.documentElement.append(host);
    }
  };
  document.documentElement.append(host);
  // Signed-in ChatGPT declares a theme. Other versions only change the
  // computed colors, so read those when a class or the OS preference changes.
  const root = document.documentElement;
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  function syncTheme() {
    const body = document.body;
    const declared = [root, body].map(node =>
      node?.matches('.dark, [data-theme="dark"]') ? "dark"
        : node?.matches('.light, [data-theme="light"]') ? "light" : null
    ).find(Boolean);
    const styles = [body, root].filter(Boolean).map(node => getComputedStyle(node));
    const page = styles.map(style => style.backgroundColor).find(value => value.startsWith("rgb("));
    const foreground = styles[0].color;
    function dark(color) {
      if (!color?.startsWith("rgb(")) return null;
      const [r, g, b] = color.match(/\d+/g).map(Number);
      return (r * .213 + g * .715 + b * .072) < 128;
    }
    const isDark = declared ? declared === "dark" : (dark(page) ?? systemTheme.matches);
    const usePage = dark(page) === isDark;
    host.dataset.theme = isDark ? "dark" : "light";
    host.style.setProperty("--margin-page", usePage ? page : "");
    host.style.setProperty("--margin-ink", dark(foreground) === !isDark ? foreground : "");
    host.style.fontFamily = styles[0].fontFamily;
  }
  syncTheme();
  const observer = new MutationObserver(syncTheme);
  for (const element of [root, document.body].filter(Boolean)) {
    observer.observe(element, { attributeFilter: ["class", "data-theme", "style"] });
  }
  systemTheme.addEventListener("change", syncTheme);
  window.addEventListener("pageshow", syncTheme);

  const fields = Object.fromEntries([...shadow.querySelectorAll("[id]")].map(node => [node.id, node]));
  function addTurn(question) {
    const turn = document.createElement("section");
    turn.innerHTML = `<div class="question" dir="auto"></div>
      <div class="response"><div class="answer" dir="auto" aria-label="ChatGPT reply"></div></div>`;
    turn.querySelector(".question").textContent = question;
    fields.read.before(turn);
    return turn.querySelector(".answer");
  }
  globalThis.marginPanel = { host, ...fields, mount, addTurn, dockIcon: dock => icons[dock] };
  // Only watch direct children. A re-render of a message is irrelevant here.
  new MutationObserver(mount).observe(root, {childList: true});
})();
