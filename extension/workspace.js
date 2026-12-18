(() => {
  const edges = ["right", "left", "bottom", "float"];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  // Only floating panels need a gap from the edge of the viewport.
  const gap = 10;
  const portable = matchMedia("(max-width: 860px)");

  function viewport() {
    const width = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth);
    const height = innerHeight;
    const shell = document.querySelector('#web-mobile-root main[data-slot="conversation"]');
    const rail = Math.max(0, Math.round(shell?.getBoundingClientRect().left || 0));
    const maxWidth = Math.max(340, Math.min(width * .6, width - rail - 370));
    const maxHeight = Math.round(height * .69);
    return { width, height, rail, maxWidth, maxHeight };
  }

  function bounds(layout, size) {
    const { width, height, rail, maxWidth, maxHeight } = size;
    const dock = portable.matches ? "bottom" : layout.dock;
    const initialWidth = clamp(width * .31, 386, 470);
    const panelWidth = clamp(layout.width || initialWidth, 340, maxWidth);
    const bottomHeight = clamp(layout.height || height * (width <= 610 ? .6 : .51), 305, maxHeight);
    const floatingHeight = clamp(layout.floatHeight || height * .79, 410, height - 2 * gap);
    if (dock === "bottom") {
      return { dock, x: 0, y: height - bottomHeight, w: width, h: bottomHeight };
    }
    if (dock === "float") {
      return {
        dock, w: panelWidth, h: floatingHeight,
        x: clamp(layout.x ?? width - panelWidth - 48, gap, width - panelWidth - gap),
        y: clamp(layout.y ?? (height - floatingHeight) / 2, gap, height - floatingHeight - gap)
      };
    }
    return {
      dock, x: dock === "left" ? rail : width - panelWidth,
      y: 0, w: panelWidth, h: height
    };
  }

  function setBounds(element, rect) {
    Object.assign(element.style, {
      left: Math.round(rect.x) + "px", top: Math.round(rect.y) + "px",
      width: Math.round(rect.w) + "px", height: Math.round(rect.h) + "px"
    });
  }

  // Some desktop layouts use viewport-wide or fixed children. Changing
  // body width alone leaves those underneath the dock. Fit only overflowing
  // ancestors of the transcript and input, from the outside in.
  const fitted = new Set();
  function releaseBounds() {
    for (const node of fitted) {
      node.removeAttribute("data-margin-fit");
      node.style.removeProperty("--margin-fit-width");
      node.style.removeProperty("--margin-fit-left");
    }
    fitted.clear();
  }

  function fitConversation(rect) {
    releaseBounds();
    if (!["right", "left"].includes(rect.dock) || document.querySelector("#web-mobile-root #mobile-composer-prompt")) return;
    const left = rect.dock === "left" ? Math.round(rect.w) : 0;
    const right = rect.dock === "right" ? Math.round(rect.x) : document.documentElement.clientWidth;
    const track = new Set();
    const roots = [
      document.querySelector('main, [role=main], [data-conversation-transcript]'),
      document.querySelector(marginChat.messages),
      marginChat.currentComposer()
    ];
    for (const anchor of roots) {
      const path = [];
      for (let n = anchor; n && n !== document.body; n = n.parentElement) path.unshift(n);
      for (const n of path) track.add(n);
    }
    for (const node of track) {
      const box = node.getBoundingClientRect();
      if (!box.width || (box.right <= right + 1 && box.left >= left - 1)) continue;
      const style = getComputedStyle(node);
      if (style.display === "inline" || style.display === "contents") continue;
      const fixed = style.position === "fixed";
      const start = Math.max(box.left, left);
      if (right - start < 180) continue;
      if (fixed && box.left < left) node.style.setProperty("--margin-fit-left", left + "px");
      node.style.setProperty("--margin-fit-width", Math.floor(right - start) + "px");
      node.setAttribute("data-margin-fit", fixed && box.left < left ? "shift" : "fit");
      fitted.add(node);
    }
  }

  globalThis.createMarginWorkspace = (ui, reflow) => {
    const root = document.documentElement;
    const storage = globalThis.chrome?.storage?.local;
    const placements = [...ui.layoutPopup.querySelectorAll("[data-place]")];
    let layout = { dock: "right" };
    let drag;
    let saved = false;
    let current;
    let shell;
    let checkFrame;
    const shellResize = new ResizeObserver(() => {
      if (ui.panel.hidden || drag || !current || current.dock !== "left") return;
      const x = viewport().rail;
      if (x !== current.x) show();
    });

    // Layout is the only persistent data. A delayed read never wins over a user action.
    storage?.get("marginLayout").then(({ marginLayout }) => {
      if (saved || drag || !edges.includes(marginLayout?.dock)) return;
      layout = marginLayout;
      if (!ui.panel.hidden) show();
    }).catch(() => {});

    function save() {
      saved = true;
      storage?.set({ marginLayout: layout }).catch(() => {});
    }

    function present() {
      ui.mount();
      ui.panel.hidden = false;
      // The manual popover lives in Chrome's top layer. The page remains
      // interactive and opening a ChatGPT menu doesn't close our sidebar.
      if (ui.panel.showPopover && !ui.panel.matches(":popover-open")) {
        try {
          ui.panel.popover = "manual";
          ui.panel.showPopover();
        } catch {
          ui.panel.removeAttribute("popover");
        }
      }
    }

    function verify() {
      if (ui.panel.hidden || document.hidden || drag) return;
      present();
      const box = ui.panel.getBoundingClientRect();
      if (box.width > 100 && box.height > 100 && box.left >= -1 && box.top >= -1 &&
          box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1 &&
          getComputedStyle(ui.panel).visibility === "visible") return;
      // Never strand a blank gutter if a host style or viewport clips us.
      releaseBounds();
      root.removeAttribute("data-margin-study");
      root.style.removeProperty("--margin-space");
      ui.panel.removeAttribute("popover");
      current = bounds({dock: "float"}, viewport());
      ui.panel.dataset.dock = current.dock;
      setBounds(ui.panel, current);
    }
    function scheduleCheck() {
      cancelAnimationFrame(checkFrame);
      checkFrame = requestAnimationFrame(verify);
    }
    ui.panel.addEventListener("toggle", () => {
      if (!ui.panel.hidden && ui.panel.hasAttribute("popover")) scheduleCheck();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !ui.panel.hidden) show();
    });

    function show() {
      const size = viewport();
      const rect = bounds(layout, size);
      const vertical = rect.dock !== "bottom";
      reflow(true, () => {
        present();
        ui.panel.dataset.dock = rect.dock;
        setBounds(ui.panel, rect);
        root.dataset.marginStudy = rect.dock;
        const space = vertical ? rect.w : rect.h;
        root.style.setProperty("--margin-space", Math.round(space) + "px");
        fitConversation(rect);
      });
      if (current?.dock !== rect.dock) ui.layout.innerHTML = ui.dockIcon(rect.dock);
      current = rect;
      // The site's navigation rail can collapse without resizing the window.
      const nextShell = rect.dock === "left" && document.querySelector('#web-mobile-root main[data-slot="conversation"]');
      if (nextShell !== shell) {
        shellResize.disconnect();
        shell = nextShell;
        if (shell) shellResize.observe(shell);
      }
      for (const option of placements) {
        option.disabled = portable.matches && option.dataset.place !== "bottom";
        option.setAttribute("aria-pressed", String(rect.dock === option.dataset.place));
      }
      ui.resize.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
      ui.resize.setAttribute("aria-valuemin", vertical ? 340 : Math.min(305, size.maxHeight));
      ui.resize.setAttribute("aria-valuemax", Math.round(vertical ? size.maxWidth : size.maxHeight));
      ui.resize.setAttribute("aria-valuenow", Math.round(vertical ? rect.w : rect.h));
      scheduleCheck();
    }

    function hide() {
      cancel();
      cancelAnimationFrame(checkFrame);
      shellResize.disconnect();
      shell = null;
      reflow(false, () => {
        releaseBounds();
        ui.panel.hidden = true;
        if (ui.panel.hasAttribute("popover")) ui.panel.removeAttribute("popover");
        root.removeAttribute("data-margin-study");
        root.style.removeProperty("--margin-space");
      });
    }

    function place(dock) {
      if (!edges.includes(dock) || (portable.matches && dock !== "bottom")) return;
      layout.dock = dock;
      show();
      save();
    }

    function reset() {
      layout = { dock: "right" };
      show();
      save();
    }

    function resize(from, dx, dy) {
      const size = drag?.size || viewport();
      const { maxWidth, maxHeight, width, height } = size;
      if (from.dock === "bottom") {
        layout.height = clamp(from.h - dy, 305, maxHeight);
      } else if (from.dock === "float") {
        layout.x = from.x;
        layout.y = from.y;
        layout.width = clamp(from.w + dx, 340, Math.min(maxWidth, width - from.x - gap));
        layout.floatHeight = clamp(from.h + dy, 410, height - from.y - gap);
      } else {
        layout.width = clamp(from.w + (from.dock === "right" ? -dx : dx), 340, maxWidth);
      }
      // Changing the app width rewraps every paragraph in the lesson.
      // Resize the panel live, then reflow the app once on pointerup.
      if (drag) setBounds(ui.panel, bounds(layout, size));
      else show();
    }

    function start(event) {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      const moving = event.currentTarget === ui.drag;
      if (moving && portable.matches) return;
      event.preventDefault();
      if (!moving) ui.resize.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag = {
        moving, id: event.pointerId, startX: event.clientX, startY: event.clientY,
        from: current, size: viewport(), original: { ...layout }
      };
    }

    function slide(event) {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.active && Math.hypot(dx, dy) < 4) return;
      drag.active = true;
      if (!drag.moving) return resize(drag.from, dx, dy);

      // Move the panel over the page, then reflow the lesson only once on drop.
      const size = drag.size;
      const floating = bounds({ ...layout, dock: "float", x: drag.from.x + dx, y: drag.from.y + dy }, size);
      if (drag.from.dock === "bottom") {
        floating.x = clamp(event.clientX - floating.w / 2, gap, size.width - floating.w - gap);
      }
      setBounds(ui.panel, floating);
      ui.panel.dataset.dock = "float";
      ui.panel.toggleAttribute("data-moving", true);
      const snap = Math.min(175, size.width * .15);
      let dock = "float";
      if (event.clientY > size.height - 100) dock = "bottom";
      else if (event.clientX < snap) dock = "left";
      else if (event.clientX > size.width - snap) dock = "right";
      drag.drop = { ...layout, dock };
      if (dock === "float") {
        drag.drop.x = floating.x;
        drag.drop.y = floating.y;
      }
      ui.preview.hidden = dock === "float";
      if (!ui.preview.hidden) setBounds(ui.preview, bounds(drag.drop, size));
    }

    function end(commit) {
      if (!drag) return;
      const action = drag;
      drag = null;
      ui.preview.hidden = true;
      ui.panel.removeAttribute("data-moving");
      if (!action.active) return;
      if (!commit) layout = action.original;
      else if (action.drop) layout = action.drop;
      show();
      if (commit) save();
    }

    function cancel() {
      end(false);
    }

    for (const handle of [ui.drag, ui.resize]) {
      handle.addEventListener("pointerdown", start);
      handle.addEventListener("pointermove", slide);
      handle.addEventListener("pointerup", event => {
        if (drag?.id === event.pointerId) end(true);
      });
      handle.addEventListener("lostpointercapture", cancel);
      handle.addEventListener("pointercancel", cancel);
    }
    ui.resize.addEventListener("dblclick", () => {
      delete layout.width;
      delete layout.height;
      delete layout.floatHeight;
      show();
      save();
    });
    ui.resize.addEventListener("keydown", event => {
      const deltas = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
      if (!Object.hasOwn(deltas, event.key)) return;
      event.preventDefault();
      resize(current, ...deltas[event.key]);
      save();
    });
    window.addEventListener("resize", () => {
      if (ui.panel.hidden) return;
      cancel();
      show();
    });
    return { show, hide, place, reset, cancel, dragging: () => Boolean(drag) };
  };
})();
