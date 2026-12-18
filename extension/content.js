(() => {
  // One pass over a message produces a safe preview and the corresponding
  // plain-text prompt. Never copy page markup, styles, handlers or resource URLs.
  const formula = ".katex,.katex-display,math,mjx-container,[data-latex],[data-tex],[data-math]";
  const tableSelector = "table,[role=table],[role=grid],[role=treegrid]";
  const mediaSelector = "img,canvas,video,audio,iframe,svg:has(text),svg:has(title),svg[aria-label],svg[viewBox],svg:has(circle),[role=img],[role=graphics-document],section:has(> button[aria-label] + [aria-hidden=true] iframe)";
  const special = [formula, tableSelector, mediaSelector, "pre,code,blockquote,ul,ol,dl,sup,sub,figure,[role=list],[role=code]"].join(",");
  const tags = new Set("p br h1 h2 h3 h4 h5 h6 strong b em i u s del mark sub sup code pre ul ol li dl dt dd blockquote hr table thead tbody tfoot tr th td caption kbd figure figcaption div".split(" "));
  const roles = {table:"table", grid:"table", treegrid:"table", rowgroup:"tbody", row:"tr", columnheader:"th", rowheader:"th", cell:"td", gridcell:"td", list:"ul", listitem:"li", code:"code"};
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

  function describe(node) {
    const kind = node.localName;
    const label = (node.getAttribute("alt") || node.getAttribute("aria-label") || node.getAttribute("title") || "").trim();
    if (kind === "svg") {
      // For a plotted series, axis tick labels in DOM order are not a
      // description of its data. Keep the accessible summary for narration.
      if (node.querySelector("line,path,circle,rect,ellipse,polygon,polyline")) {
        const summary = label || node.querySelector("desc,title")?.textContent?.trim();
        if (summary) return summary;
      }
      const parts = [label];
      for (const n of node.querySelectorAll("title,desc,text,foreignObject")) {
        if (n.closest("defs,symbol,script,style,[hidden],[aria-hidden=true]") || getComputedStyle(n).display === "none") continue;
        const value = (n.localName === "foreignObject" ? n.firstElementChild?.innerText : n.textContent)?.trim();
        // A title often repeats the accessible name. Data labels, including
        // repeated chart values, must stay in their original order.
        if (value && !(n.localName === "title" && value === label)) parts.push(value);
      }
      if (parts.length === 1 && !label && node.getBoundingClientRect().width < 64) return "";
      return parts.filter(Boolean).join(" · ") || "Diagram in the main conversation";
    }
    const {width, height} = node.getBoundingClientRect();
    if (!label && kind === "img" && width < 32 && height < 32 && node.hasAttribute("alt") && node.naturalWidth && node.naturalWidth < 240) return "";
    if (!label && kind === "iframe" && (width < 32 || height < 32)) return "";
    if (kind === "iframe") return label ? label + " (interactive view in ChatGPT)" : "Interactive content in the main conversation";
    if (label) return label;
    if (kind === "audio") return "Audio in the main conversation";
    if (kind === "video") return "Video in the main conversation";
    if (kind === "canvas") return "Chart in the main conversation";
    return "Image in the main conversation";
  }

  function capture(source, range, preview = true) {
    const fragment = document.createDocumentFragment();
    const print = [], spoken = [];
    let images = 0;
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
      if (node.nodeType !== 1 || node.matches("object,embed,template,noscript,style,script")) return;
      if (node.matches(marginTranscript.skip)) {
        if (node.localName === "button" && marginCharts.isLauncher(node)) {
          const button = marginCharts.launcher(node);
          const math = node.querySelector(formula);
          const value = math && equation(math, button);
          const label = document.createElement("span");
          label.textContent = "Open visualization";
          button.append(label);
          parent.append(button);
          append("\n" + (value?.text || "Interactive visualization") + "\n",
            "\n" + (value?.speech || "Interactive visualization") + "\n");
          return;
        }
        // Some lessons wrap each illustration in a zoom button.
        if (node.matches("button,[role=button]") && !node.closest("[hidden],[aria-hidden=true],[role=toolbar],[inert]") &&
            getComputedStyle(node).display !== "none") {
          for (const image of node.querySelectorAll("img,svg,canvas")) {
            if (image.getBoundingClientRect().width >= 60 || image.naturalWidth >= 240 || (image.localName === "img" && !image.complete)) visit(image, parent);
          }
        }
        return;
      }
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") return;
      if (node.matches(formula)) {
        const value = equation(node, parent);
        append(value.text, value.speech);
        return;
      }
      if (node.matches("img,canvas,video,audio,iframe,svg") ||
          (node.matches("[role=img],[role=graphics-document]") && !node.querySelector("img,svg,canvas") && !node.textContent.trim())) {
        const description = describe(node);
        if (!description) return;
        const media = preview && node.matches("img,canvas,svg") && images++ < 24 &&
          marginCharts.preview(node, description);
        if (media) parent.append(media);
        else {
          const caption = document.createElement("span");
          caption.className = "media";
          caption.textContent = description;
          parent.append(caption);
        }
        append("\n" + description + "\n");
        return;
      }
      const role = node.getAttribute("role");
      let name = Object.hasOwn(roles, role) ? roles[role] : node.localName;
      if (role === "heading") {
        const level = node.getAttribute("aria-level");
        name = "h" + (/^[1-6]$/.test(level) ? level : "3");
      }
      if (role === "img" || role === "graphics-document") name = "figure";
      // A grid often has multiple layout-only wrappers around each row and
      // cell. Flatten them so the result remains a valid, aligned table.
      if (["table","thead","tbody","tfoot","tr"].includes(parent.localName) &&
          !["caption","thead","tbody","tfoot","tr","td","th"].includes(name)) {
        node.childNodes.forEach(child => visit(child,parent));
        return;
      }
      if (node === source && name === "li") name = "div";
      let target = parent;
      if (tags.has(name)) {
        target = document.createElement(name);
        if (name === "figure") {
          const title = node.getAttribute("aria-label")?.trim();
          if (title && !node.textContent.includes(title) && !node.querySelector("img,svg,figcaption")) {
            const heading = document.createElement("strong");
            heading.textContent = title;
            target.append(heading);
            append("\n" + title);
          }
        }
        if (name === "td" || name === "th") {
          const cols = Number(node.getAttribute("aria-colspan") || node.colSpan);
          const rows = Number(node.getAttribute("aria-rowspan") || node.rowSpan);
          if (cols > 1 && cols <= 1000) target.colSpan = cols;
          if ((rows > 1 && rows <= 65534) || rows === 0) target.rowSpan = rows;
          if (role === "columnheader") target.scope = "col";
          if (role === "rowheader") target.scope = "row";
          if (parent.children.length) append(" | ", ", ");
        }
        if (name === "ol" && node.hasAttribute("start")) target.start = node.start;
        if (name === "table") {
          const box = document.createElement("div");
          box.className = "tableScroll";
          box.tabIndex = 0;
          const label = node.getAttribute("aria-label")?.trim();
          if (label && !node.querySelector("caption")) {
            const caption = document.createElement("caption");
            caption.textContent = label;
            target.append(caption);
            append("\n" + label);
          }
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
      const code = name === "pre" && node.querySelectorAll("code").length === 1 && node.querySelector("code");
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
    const table = source.closest(tableSelector);
    if (table && !source.closest("td,th,[role=cell],[role=gridcell]")) source = table;
    else if (equationRoot) source = equationRoot;
    else if (source.closest("pre")) source = source.closest("pre");
    if (source.matches(special) || source.querySelector(special)) return capture(source, range);
  }
  globalThis.marginContent = {capture, selection, formula, special};
})();
