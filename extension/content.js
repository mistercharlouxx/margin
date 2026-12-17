(() => {
  // One pass over a message produces a safe preview and the corresponding
  // plain-text prompt. Never copy page markup, styles, handlers or resource URLs.
  const formula = ".katex,.katex-display,math,mjx-container,[data-latex],[data-tex],[data-math]";
  const special = formula + ",table,pre,code,blockquote,ul,ol,sup,sub,[role=table],[role=grid],img,canvas,video";
  const tags = new Set("p br h1 h2 h3 h4 h5 h6 strong b em i u s del mark sub sup code pre ul ol li dl dt dd blockquote hr table thead tbody tfoot tr th td caption kbd figure figcaption div".split(" "));
  const roles = {table:"table", grid:"table", rowgroup:"tbody", row:"tr", columnheader:"th", rowheader:"th", cell:"td", gridcell:"td"};
  const mathTags = new Set("math mrow mi mo mn ms mtext mspace mfrac msub msup msubsup munder mover munderover msqrt mroot mtable mtr mtd mpadded mstyle menclose".split(" "));
  const lines = new Set("p br h1 h2 h3 h4 h5 h6 div pre li dl dt dd blockquote hr table tr caption figure figcaption".split(" "));

  function mathText(node) {
    if (!node) return "";
    const parts = Array.from(node.children, mathText);
    const [a,b,c] = parts;
    switch (node.localName) {
      case "annotation": case "annotation-xml": return "";
      case "mfrac": return "(" + a + ")/(" + b + ")";
      case "msqrt": return "√(" + parts.join("") + ")";
      case "mroot": return "root(" + b + "," + a + ")";
      case "msup": return a + "^(" + b + ")";
      case "msub": return a + "_{" + b + "}";
      case "msubsup": case "munderover": return a + "_{" + b + "}^{" + c + "}";
      case "munder": return a + "_{" + b + "}";
      case "mover": return a + "^{" + b + "}";
      default: return parts.length ? parts.join("") : node.textContent.trim();
    }
  }

  function copyMath(node, parent) {
    if (node.nodeType === 3) return parent.append(node.data);
    if (node.nodeType !== 1 || node.localName.startsWith("annotation")) return;
    let target = parent;
    if (mathTags.has(node.localName)) {
      target = document.createElementNS("http://www.w3.org/1998/Math/MathML", node.localName);
      parent.append(target);
    }
    node.childNodes.forEach(child => copyMath(child, target));
  }

  function equation(node, parent) {
    const math = node.matches("math") ? node : node.querySelector("math");
    const tex = (node.getAttribute("data-latex") || node.getAttribute("data-tex") ||
      node.querySelector('annotation[encoding*="tex" i],script[type^="math/tex"]')?.textContent ||
      node.getAttribute("data-math") || "").trim();
    const linear = mathText(math) || node.getAttribute("aria-label") || node.textContent.trim().replace(/\s+/g," ");
    const span = document.createElement("span");
    span.className = "equation";
    if (node.matches(".katex-display,[display=block],[display=true]") || math?.getAttribute("display") === "block") {
      span.classList.add("display");
    }
    if (tex) {
      try {
        temml.render(tex, span, {trust:false, throwOnError:true, maxExpand:500, maxSize:[12,12]});
      } catch {
        span.replaceChildren();
      }
    }
    if (!span.textContent && math) copyMath(math, span);
    if (!span.textContent) span.textContent = tex || linear;
    span.title = tex || linear;
    parent.append(span);
    return {text:tex ? "\\(" + tex + "\\)" : linear, speech:mathText(span.querySelector("math")) || linear || tex};
  }

  function capture(source, range) {
    const fragment = document.createDocumentFragment();
    const print = [], spoken = [];
    function append(text, speech = text) {
      print.push(text);
      spoken.push(speech);
    }
    function visit(node, parent) {
      if (range && !range.intersectsNode(node)) return;
      if (node.nodeType === 3) {
        if (parent.nodeName === "TR" && !node.data.trim()) return;
        const start = node === range?.startContainer ? range.startOffset : 0;
        const end = node === range?.endContainer ? range.endOffset : node.length;
        const value = node.data.slice(start,end);
        parent.append(value);
        append(value);
        return;
      }
      if (node.nodeType !== 1 || node.matches(marginTranscript.skip)) return;
      if (node.matches(formula)) {
        const value = equation(node, parent);
        append(value.text, value.speech);
        return;
      }
      if (node.matches("img,canvas,video")) {
        const alt = node.getAttribute("alt") || node.getAttribute("aria-label") || "Media in the main conversation";
        parent.append(alt);
        append(alt);
        return;
      }
      if (node.matches("object,embed,template,noscript,style,script") ||
          getComputedStyle(node).display === "none") return;
      const role = node.getAttribute("role");
      let name = Object.hasOwn(roles, role) ? roles[role] : node.localName;
      if (node === source && name === "li") name = "div";
      let target = parent;
      if (tags.has(name)) {
        target = document.createElement(name);
        if (name === "td" || name === "th") {
          if (node.colSpan > 1) target.colSpan = node.colSpan;
          if (node.rowSpan > 1) target.rowSpan = node.rowSpan;
          if (parent.children.length) append(" | ", ", ");
        }
        if (name === "ol" && node.hasAttribute("start")) target.start = node.start;
        if (name === "table") {
          const box = document.createElement("div");
          box.className = "tableScroll";
          box.tabIndex = 0;
          parent.append(box);
          box.append(target);
        } else parent.append(target);
      }
      const fieldStart = print.length;
      const isLine = lines.has(name) && !(name === "div" && node.closest("pre"));
      if (isLine) append("\n");
      if (name === "li") append("• ", "");
      if (name === "sup") append("^(");
      if (name === "sub") append("_(");
      const code = name === "pre" && node.querySelector("code");
      if (code) visit(code,target);
      else node.childNodes.forEach(child => visit(child,target));
      if (name === "sup" || name === "sub") append(")");
      if (name === "td" || name === "th") {
        // Keep a single row together even when cells have paragraph wrappers.
        const clean = parts => parts.splice(fieldStart).join("").replace(/\s+/gu, " ").trim();
        append(clean(print), clean(spoken));
      }
      if (isLine && name !== "br") append("\n");
    }
    visit(source,fragment);
    const stringify = parts => parts.join("").replace(/\n{3,}/g,"\n\n").trim();
    return {fragment, text:stringify(print), speech:stringify(spoken)};
  }

  function selection(range) {
    let source = range.commonAncestorContainer;
    if (source.nodeType === 3) source = source.parentElement;
    const equationRoot = source.closest(formula);
    const table = source.closest("table,[role=table],[role=grid]");
    if (table && !source.closest("td,th,[role=cell],[role=gridcell]")) source = table;
    else if (equationRoot) source = equationRoot;
    else if (source.closest("pre")) source = source.closest("pre");
    if (source.matches(special) || source.querySelector(special)) return capture(source, range);
  }
  globalThis.marginContent = {capture, selection, formula, special};
})();
