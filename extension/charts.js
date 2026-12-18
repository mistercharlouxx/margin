(() => {
  const ui = marginPanel;
  const shadow = ui.host.shadowRoot;
  const {plotViewer:viewer, plotStage:stage} = ui;
  const originals = new WeakMap(), answers = new WeakMap(), bitmaps = new WeakMap();
  const targets = ".plotExpand,.plotNative,.media[data-picture]";
  let current, live;

  // Some ChatGPT layouts supply a visualization launcher and a decorative
  // miniature instead of an inline plot. Let ChatGPT open its own dialog.
  function isLauncher(node) {
    return node?.isConnected && !node.disabled && !node.form &&
      node.matches("section > button[aria-label]") &&
      /^(show visualization|afficher la visualisation|mostrar visualización)$/i.test(node.ariaLabel || node.getAttribute("aria-label")) &&
      node.nextElementSibling?.matches("[aria-hidden=true]:has(iframe)") &&
      !node.closest(marginTimeline.outside) && node.getClientRects().length;
  }
  function launcher(source) {
    const button = document.createElement("button");
    button.className = "plotNative";
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    originals.set(button, {source:new WeakRef(source)});
    return button;
  }
  function launch(button) {
    const source = originals.get(button)?.source.deref();
    if (!isLauncher(source)) {
      button.textContent = "Visualization unavailable in this reply";
      button.disabled = true;
      return;
    }
    const path = location.pathname;
    const scroller = marginReading.containerFor(source);
    const top = scroller.scrollTop;
    function keepPlace() {
      if (scroller.isConnected && path === location.pathname && scroller.scrollTop !== top) {
        scroller.scrollTo({top, behavior:"instant"});
      }
    }
    source.click();
    keepPlace();
    requestAnimationFrame(keepPlace);
  }

  // Images are already decoded in the tab. Do not fetch a URL or copy any
  // controls, styles or event handlers into the extension.
  function bitmap(source, large) {
    const photo = source instanceof HTMLImageElement;
    if (photo && (!source.complete || !source.naturalWidth)) return;
    const w = photo ? source.naturalWidth : source.width;
    const h = photo ? source.naturalHeight : source.height;
    if (!w || !h || (!photo && (w < 120 || h < 60))) return;
    const cached = photo && bitmaps.get(source);
    if (cached && cached.src === source.currentSrc && cached.large === large) return cached.image.cloneNode();
    const scale = Math.min(1, (large ? 1920 : 640) / w, (large ? 1440 : 420) / h);
    const pixels = document.createElement("canvas");
    pixels.width = Math.max(1, Math.round(w * scale));
    pixels.height = Math.max(1, Math.round(h * scale));
    try {
      pixels.getContext("2d").drawImage(source, 0, 0, pixels.width, pixels.height);
      if (!photo) {
        // A newly mounted canvas often has no drawing yet.
        const sample = document.createElement("canvas");
        sample.width = sample.height = 32;
        const ctx = sample.getContext("2d");
        ctx.drawImage(pixels, 0, 0, 32, 32);
        const colors = new Uint32Array(ctx.getImageData(0, 0, 32, 32).data.buffer);
        if (!colors.some(color => color !== colors[0])) return;
      }
      const image = new Image(pixels.width, pixels.height);
      image.src = large ? pixels.toDataURL("image/png") : pixels.toDataURL("image/webp", .9);
      if (photo) bitmaps.set(source, {src:source.currentSrc, large, image});
      return image;
    } catch (error) {
      // Chrome may allow displaying cross-origin pixels but prohibit reading
      // or exporting them. The painted canvas stays subject to that rule.
      if (large && error.name === "SecurityError") return pixels;
    }
  }

  // Only surface the live option for self-contained widgets with signs of
  // interaction. A plain figure should just offer enlargement.
  function widget(source) {
    if (!source?.isConnected || !source.matches("svg,canvas") || !viewer.showPopover ||
        source.closest("a,button,[role=button],[popover],form,[contenteditable=true]," + marginTimeline.outside)) return;
    const rect = source.getBoundingClientRect();
    let candidate;
    for (let box = source.parentElement, i = 0; box && i < 4; i++, box = box.parentElement) {
      if (!box.matches("div,section,figure") ||
          box.matches(marginChat.messages + "," + marginTimeline.region + ",.markdown,.prose,[data-message-content],[data-assistant-markdown]") ||
          box.querySelector("article,iframe,nav,form,textarea,[contenteditable=true],[data-message-id],[data-turn],[role=toolbar],a[href]")) break;
      const bounds = box.getBoundingClientRect();
      if (!bounds.height || !bounds.width || bounds.height > rect.height + 280 || bounds.width > rect.width * 1.8) break;
      if ([...box.querySelectorAll("svg,canvas")].some(n => n !== source && n.getBoundingClientRect().width > 80)) break;
      candidate ||= box;
      if (box.querySelector('button,select,input[type="range"],[role=slider],[role=tab]')) return box;
    }
    if (source.matches("[tabindex]") || source.querySelector("[tabindex],[role=slider]") ||
        /interacti|drag|déplac|arrastr/i.test(source.getAttribute("aria-label"))) return candidate;
  }

  // A streaming chart can gain its line or points before the surrounding
  // prose changes. Compare local previews, without revisiting earlier turns.
  function visuals(fragment) {
    return [...fragment.querySelectorAll(targets)].map(item => ({
      source:originals.get(item)?.source,
      pixels:item.querySelector("img")?.getAttribute("src"),
      kind:item.className
    }));
  }
  function changed(before = [], after = []) {
    return before.length !== after.length || after.some(({source, pixels, kind}, i) =>
      source?.deref() !== before[i].source?.deref() || pixels !== before[i].pixels || kind !== before[i].kind);
  }

  function preview(source, description) {
    const photo = source.localName === "img";
    const large = !photo || source.getBoundingClientRect().width >= 230 || source.naturalWidth >= 350 ||
      /chart|graph|plot|diagram|regression|histogram|courbe/i.test(description) ||
      (description === "Image in the main conversation" && source.naturalWidth >= 120);
    const image = source.localName === "svg" ? marginDiagram.render(source) : bitmap(source, large);
    if (!image && !photo) return;
    const expand = large && image;
    const wrap = document.createElement(expand ? "button" : "span");
    if (expand) {
      wrap.type = "button";
      wrap.className = "plotExpand";
      image.className = "plotPreview";
      if (image instanceof HTMLImageElement) image.alt = description;
      else image.setAttribute("aria-label", description);
      const label = document.createElement("span");
      label.textContent = widget(source) ? "View chart and interact" : "Enlarge";
      wrap.append(image, label);
    } else {
      wrap.className = "media";
      wrap.dataset.picture = "";
      if (image) { image.alt = ""; wrap.append(image); }
      wrap.append(description);
    }
    originals.set(wrap, {source:new WeakRef(source), description});
    return wrap;
  }

  // Cloning a selection doesn't copy event listeners or canvas pixels.
  function copy(node) {
    const result = node.cloneNode(true);
    const items = result.querySelectorAll(targets);
    node.querySelectorAll(targets).forEach((original, i) => {
      const record = originals.get(original);
      if (record) originals.set(items[i], record);
    });
    const copies = result.querySelectorAll("canvas");
    node.querySelectorAll("canvas").forEach((picture, i) =>
      copies[i].getContext("2d").drawImage(picture, 0, 0));
    return result;
  }

  // A streamed reply can finish before its image loads. Refresh only that
  // picture, even when the passage is pinned and the reply watcher has ended.
  document.addEventListener("load", event => {
    if (!(event.target instanceof HTMLImageElement)) return;
    for (const item of shadow.querySelectorAll(targets)) {
      const record = originals.get(item);
      if (record?.source.deref() === event.target) {
        item.replaceWith(preview(event.target, record.description));
      }
    }
  }, true);

  function zoom(enabled) {
    stage.toggleAttribute("data-zoom", enabled);
    ui.plotZoom.setAttribute("aria-pressed", String(enabled));
    ui.plotZoom.setAttribute("aria-label", enabled ? "Fit image" : "Zoom in");
    ui.plotZoom.textContent = enabled ? "Fit" : "2×";
    stage.scrollLeft = enabled ? stage.clientWidth / 2 : 0;
    stage.scrollTop = enabled ? stage.clientHeight / 2 : 0;
  }
  function toggleZoom() {
    if (!live) zoom(!stage.hasAttribute("data-zoom"));
  }
  function open(button) {
    if (current) return;
    const record = originals.get(button);
    if (!record) return;
    const source = record.source.deref();
    current = {button, source, answer:button.closest(".answer"), path:location.pathname};
    ui.plotTitle.textContent = source?.matches("svg,canvas") ? "Chart" : "Image";
    ui.plotLive.hidden = !widget(source);
    ui.plotZoom.hidden = false;
    viewer.hidden = false;
    if (viewer.showPopover) {
      viewer.popover = "manual";
      try { viewer.showPopover(); } catch { viewer.removeAttribute("popover"); }
    }
    stage.replaceChildren(copy(button).firstElementChild);
    zoom(false);
    ui.plotClose.focus({preventScroll:true});
  }

  // Promote the *existing* widget to Chrome's top layer. Its DOM parent,
  // React listeners, current data and pointer capture all stay intact.
  // Reserve its original space while the student works in the viewer.
  function interact() {
    const box = widget(current?.source);
    if (!box || live || current.path !== location.pathname) return;
    const rect = box.getBoundingClientRect();
    const style = getComputedStyle(box);
    const slot = document.createElement("div");
    slot.setAttribute("aria-hidden", "true");
    Object.assign(slot.style, {height:rect.height+"px", width:rect.width+"px",
      margin:style.margin, visibility:"hidden", pointerEvents:"none", flexShrink:"0"});
    const scroller = marginReading.containerFor(box.parentElement);
    live = {box, slot, scroller, top:scroller.scrollTop, width:rect.width, height:rect.height};
    box.before(slot);
    box.dataset.marginLivePlot = "";
    box.popover = "manual";
    try {
      box.showPopover();
      if (!box.matches(":popover-open")) throw new Error("Unavailable");
    } catch {
      restore();
      ui.plotLive.hidden = true;
      return;
    }
    ui.plotTitle.textContent = "Live chart";
    ui.plotLive.hidden = ui.plotZoom.hidden = true;
    stage.replaceChildren();
    position();
    scroller.scrollTop = live.top;
    ui.plotClose.focus({preventScroll:true});
  }

  function position() {
    if (!live) return;
    const {box, width, height} = live;
    const rect = stage.getBoundingClientRect();
    const scale = Math.min(rect.width / width, rect.height / height, 1.5);
    const left = rect.left + (rect.width - width * scale) / 2;
    const top = rect.top + (rect.height - height * scale) / 2;
    for (const [key, value] of Object.entries({width, height, left, top, scale})) {
      box.style.setProperty("--margin-plot-" + key, value + (key === "scale" ? "" : "px"));
    }
  }

  function restore() {
    if (!live) return;
    const {box, slot, scroller, top} = live;
    if (box.matches(":popover-open")) box.hidePopover();
    box.removeAttribute("popover");
    delete box.dataset.marginLivePlot;
    for (const key of ["width", "height", "left", "top", "scale"]) box.style.removeProperty("--margin-plot-" + key);
    slot.remove();
    if (scroller.isConnected && current.path === location.pathname) scroller.scrollTop = top;
    live = null;
  }

  function close(refresh = true) {
    if (!current) return;
    const {button, answer, path} = current;
    const update = live && refresh && path === location.pathname && answer?.isConnected;
    const source = update && answers.get(answer)?.deref();
    const index = update && [...answer.querySelectorAll(".plotExpand")].indexOf(button);
    restore();
    current = null;
    if (viewer.showPopover && viewer.matches(":popover-open")) viewer.hidePopover();
    viewer.hidden = true;
    stage.replaceChildren();
    let focus = button;
    if (source?.isConnected && index >= 0 && !source.closest(marginTimeline.outside)) {
      const value = marginTranscript.preview(source);
      if (value.text) {
        marginTranscript.display(answer, value);
        marginCharts.onRefresh?.(answer, value.text);
        focus = answer.querySelectorAll(".plotExpand")[index];
      }
    }
    if (refresh) (focus?.isConnected ? focus : ui.question).focus({preventScroll:true});
  }

  shadow.addEventListener("click", event => {
    if (!event.isTrusted) return;
    const button = event.target.closest(".plotExpand,.plotNative");
    if (button?.matches(".plotNative")) launch(button);
    else if (button) open(button);
  });
  ui.plotLive.addEventListener("click", event => { if (event.isTrusted) interact(); });
  ui.plotZoom.addEventListener("click", toggleZoom);
  stage.addEventListener("click", toggleZoom);
  ui.plotClose.addEventListener("click", () => close());
  viewer.addEventListener("click", event => { if (event.target === viewer) close(); });
  window.addEventListener("resize", position);
  window.addEventListener("keydown", event => {
    if (!current || event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  }, true);
  globalThis.marginCharts = {
    preview, copy, close, isLauncher, launcher, visuals, changed, isLive:() => Boolean(live),
    bind(element, source) {
      if (source) answers.set(element, new WeakRef(source));
      else answers.delete(element);
    }
  };
})();
