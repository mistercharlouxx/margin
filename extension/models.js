(() => {
  const picker = [
    '[data-testid="model-switcher-dropdown-button"]',
    '[data-testid="model-switcher-button"]',
    '[data-testid="model-picker-button"]',
    '[data-testid="model-selector"]',
    '[data-testid="composer-model-selector"]',
    '[data-testid="model-switcher"]',
    '[data-testid="model-dropdown"]',
    '[aria-label^="Current model" i]',
    '[aria-label^="Change model" i]',
    '[aria-label^="Model selector" i]',
    '[aria-label^="Select model" i]',
    '[aria-label^="Choose model" i]',
    '[aria-label^="Switch model" i]'
  ].map(selector => `:is(button, [role="button"])${selector}`).join(", ");

  function findPicker() {
    const known = Array.from(document.querySelectorAll(picker)).find(node =>
      node.getClientRects().length && getComputedStyle(node).visibility === "visible" &&
      !(node.form && node.type === "submit" && !node.hasAttribute("aria-haspopup")) &&
      !node.closest('a, [data-message-author-role], [data-message-role], [role="menu"], [role=dialog], aside')
    );
    if (known) return known;
    const scope = globalThis.marginChat?.currentComposer();
    if (!scope) return;
    // The workspace picker may only be labelled with a version and mode.
    const options = Array.from(scope.querySelectorAll('button, [role=button], [aria-haspopup=menu]')).filter(node => {
      if (!node.getClientRects().length || node.matches('[type=submit], [data-composer-submit]') ||
          node.closest('[role=menu], [contenteditable=true], [data-testid=attachment]')) return false;
      const name = node.innerText?.trim() || node.getAttribute("aria-label") || "";
      return name.length < 65 && /^(?:GPT[- ]?\d|o\d\b|\d+\.\d+\s+[a-z]|auto$|thinking$|instant$|pro$)/i.test(name);
    });
    if (options.length === 1) return options[0];
  }

  function modelName(trigger) {
    const description = trigger.getAttribute("aria-label") || "";
    const current = description.match(/current model(?: is)?[ :,]+(.+)/i)
      || description.match(/(?:model selector|select model|choose model|switch model)\s*[:,]\s*(.+)/i);
    const text = trigger.innerText.trim().replace(/\s+/g, " ");
    return text && !/^(?:ChatGPT|Model|Select model|Choose model|Switch model)$/i.test(text)
      ? text : current?.[1] || "ChatGPT model";
  }

  function expanded(trigger) {
    return trigger.getAttribute("aria-expanded") === "true" || trigger.dataset.state === "open";
  }

  globalThis.createMarginModels = ({ button, label, status }) => {
    let trigger;
    let timer;
    let clickFrame;
    const observer = new MutationObserver(() => sync(trigger));
    const replacements = new MutationObserver(records => {
      if (timer || trigger?.isConnected || document.hidden) return;
      if (!trigger && !records.some(r => Array.from(r.addedNodes).some(el =>
        el.nodeType === 1 && (el.matches(picker) || el.querySelector(picker))))) return;
      timer = setTimeout(() => { timer = null; sync(); }, 180);
    });

    function sync(existing) {
      const current = existing?.isConnected ? existing : findPicker();
      if (current !== trigger) {
        observer.disconnect();
        trigger = current;
        if (trigger) {
          observer.observe(trigger, {
            subtree: true, childList: true, characterData: true,
            attributeFilter: ["aria-label", "aria-expanded", "data-state", "disabled", "aria-disabled"]
          });
        }
      }
      const name = trigger ? modelName(trigger) : "This chat’s model";
      const available = !!trigger && !trigger.disabled && trigger.getAttribute("aria-disabled") !== "true";
      if (label.textContent !== name) label.textContent = name;
      button.dataset.available = String(available);
      button.title = available ? "Choose a model in ChatGPT" : "Model selection unavailable in this chat";
      button.setAttribute("aria-label", name === "Model" ? button.title : `${button.title}. Current model: ${name}`);
      button.setAttribute("aria-haspopup", "menu");
      button.setAttribute("aria-expanded", String(!!trigger && expanded(trigger)));
    }

    function refresh() {
      sync();
      // Don't rescan the whole conversation on a fixed timer while typing.
      replacements.observe(document.body, {subtree:true, childList:true});
    }

    function open() {
      if (button.disabled) return;
      sync();
      if (!trigger) return status("Margin uses this chat’s model. To change it, use the model picker in ChatGPT.");
      if (button.dataset.available !== "true") return status("ChatGPT has disabled model selection for now.");
      if (expanded(trigger)) return;
      status("");

      // Radix opens menus on pointerdown and cancels focus. Click-only controls
      // need a click instead. Leave the actual selection to ChatGPT's own menu.
      const target = trigger;
      const rect = target.getBoundingClientRect();
      const pointer = {
        bubbles: true, cancelable: true, pointerType: "mouse", isPrimary: true,
        clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2
      };
      target.focus({ preventScroll: true });
      const unhandled = target.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
      target.dispatchEvent(new PointerEvent("pointerup", pointer));
      cancelAnimationFrame(clickFrame);
      if (unhandled) {
        clickFrame = requestAnimationFrame(() => {
          if (!button.disabled && target === findPicker() && !expanded(target)) target.click();
        });
      }
    }

    function reset() {
      cancelAnimationFrame(clickFrame);
      clearTimeout(timer);
      replacements.disconnect();
      timer = undefined;
      observer.disconnect();
      trigger = undefined;
      label.textContent = "This chat’s model";
      button.setAttribute("aria-expanded", "false");
    }

    return { open, refresh, reset };
  };
})();
