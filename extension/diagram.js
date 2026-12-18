// Rebuild the visible plot as a static, scalable image. No page markup,
// stylesheets, links, event handlers or embedded documents cross into it.
(() => {
  const ns = "http://www.w3.org/2000/svg";
  const create = tag => document.createElementNS(ns, tag);
  const fields = {
    g: [], line: ["x1", "y1", "x2", "y2"], circle: ["cx", "cy", "r"],
    ellipse: ["cx", "cy", "rx", "ry"], rect: ["x", "y", "width", "height", "rx", "ry"],
    path: ["d"], polygon: ["points"], polyline: ["points"],
    text: ["x", "y", "dx", "dy", "rotate"], tspan: ["x", "y", "dx", "dy", "rotate"]
  };
  const paint = /^(?:none|transparent|(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color)\([a-z0-9.%, +\/-]+\))$/i;
  const length = /^[0-9.%,\s+eE-]+(?:px|em|rem|ex)?$/;
  const path = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+eE-]+$/;
  const pen = ["stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
    "stroke-dashoffset", "stroke-opacity", "vector-effect"];
  const type = ["font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline",
    "alignment-baseline", "letter-spacing", "direction"];

  function properties(node, style, keys) {
    for (const key of keys) {
      const value = style.getPropertyValue(key);
      if (value && /^[\w .,%+-]+$/.test(value)) node.setAttribute(key, value);
    }
  }

  function backdrop(svg) {
    // Chart labels often inherit their colors from a light or dark page.
    for (let element = svg; element; element = element.parentElement) {
      const color = getComputedStyle(element).backgroundColor;
      if (paint.test(color) && color !== "rgba(0, 0, 0, 0)" && color !== "transparent") return color;
    }
    return getComputedStyle(svg).colorScheme === "dark" ? "black" : "white";
  }

  function render(svg) {
    if (!(svg instanceof SVGSVGElement)) return null;
    const box = svg.getBoundingClientRect();
    if (box.width < 64 || box.height < 40 || !svg.querySelector("line,path,circle,rect,ellipse,polygon,polyline")) return null;
    const width = Math.round(box.width), height = Math.round(box.height);
    const view = svg.viewBox.baseVal;
    const root = create("svg");
    root.setAttribute("width", width);
    root.setAttribute("height", height);
    root.setAttribute("viewBox", view.width && view.height ?
      [view.x, view.y, view.width, view.height].join(" ") : "0 0 " + width + " " + height);
    const aspect = svg.getAttribute("preserveAspectRatio");
    if (aspect && /^(none|x(Min|Mid|Max)Y(Min|Mid|Max)( (slice|meet))?)$/.test(aspect)) {
      root.setAttribute("preserveAspectRatio", aspect);
    }
    root.setAttribute("font-family", "system-ui, sans-serif");
    const bg = create("rect");
    bg.setAttribute("x", view.x);
    bg.setAttribute("y", view.y);
    bg.setAttribute("width", view.width || width);
    bg.setAttribute("height", view.height || height);
    bg.setAttribute("fill", backdrop(svg));
    root.append(bg);

    // Bound processing for very dense plots. Fall back to the accessible
    // description instead of silently omitting data from a partial chart.
    let remaining = 2000, characters = 350000, shapes = 0;
    function draw(source, parent, depth) {
      if (--remaining < 0 || depth > 32) return false;
      const tag = source.localName;
      if (source.namespaceURI !== ns || !Object.hasOwn(fields, tag) || source.hasAttribute("hidden")) return true;
      const style = getComputedStyle(source);
      if (style.display === "none" || style.visibility !== "visible" || style.opacity === "0") return true;
      const node = create(tag);
      parent.append(node);
      if (/^matrix\([0-9., eE+-]+\)$/.test(style.transform)) {
        node.setAttribute("transform", style.transform);
        properties(node, style, ["transform-origin"]);
      }
      if (style.opacity !== "1") properties(node, style, ["opacity"]);
      const text = tag === "text" || tag === "tspan";
      for (const key of fields[tag]) {
        // Circles and bars may use CSS geometry. SVG text positions, line
        // endpoints and paths are attributes in the source coordinate space.
        let value = (text || tag === "line" || key === "d" || key === "points" ?
          source.getAttribute(key) : style.getPropertyValue(key)) || "";
        if (key === "d" && !value && style.d?.startsWith('path("')) value = style.d.slice(6, -2);
        characters -= value.length;
        if (characters < 0) return false;
        if ((key === "d" ? path : length).test(value)) node.setAttribute(key, value);
      }
      if (tag !== "g") {
        const fill = paint.test(style.fill) ? style.fill : "none";
        const stroke = style.stroke !== "none" && paint.test(style.stroke);
        node.setAttribute("fill", fill);
        if (style.fillOpacity !== "1") properties(node, style, ["fill-opacity"]);
        if (style.fillRule === "evenodd") node.setAttribute("fill-rule", "evenodd");
        if (stroke) {
          node.setAttribute("stroke", style.stroke);
          properties(node, style, pen);
        }
        if (text) properties(node, style, type);
        else if ((stroke || (tag !== "line" && fill !== "none")) &&
                 (tag !== "path" || node.hasAttribute("d"))) shapes++;
      }
      if (tag === "g" || text) {
        for (const child of source.childNodes) {
          if (text && child.nodeType === Node.TEXT_NODE) {
            characters -= child.length;
            if (characters < 0) return false;
            // Invalid XML controls or unpaired surrogates must not break
            // image decoding or the rest of the reply during streaming.
            node.append(child.data.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, "\ufffd"));
          } else if (child.nodeType === Node.ELEMENT_NODE && !draw(child, node, depth + 1)) return false;
        }
      }
      return true;
    }
    for (const child of svg.children) if (!draw(child, root, 0)) return null;
    if (!shapes) return null;
    const xml = new XMLSerializer().serializeToString(root);
    if (xml.length > 750000) return null;
    const image = new Image(width, height);
    image.alt = svg.getAttribute("aria-label") || svg.querySelector("title")?.textContent || "Chart";
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    return image;
  }

  globalThis.marginDiagram = {render};
})();
