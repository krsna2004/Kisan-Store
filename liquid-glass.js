/* Liquid Glass: the bending at the edge of the glass, and a check that it stays
   smooth. Loaded by script.js after the page, on fast enough devices only.

   Bending: each piece of glass gets an SVG filter whose "map" picture says, for
   every pixel, where to take the background from. Near the rim it is taken from
   further inside, as thick curved glass does. Only Chrome, Edge and other
   Chromium browsers can use such a filter on what is behind an element; Safari
   and Firefox show the same glass without the bending. */
(function () {
  "use strict";

  var root = document.documentElement;
  var agent = navigator.userAgent;
  var level = "";
  try { level = sessionStorage.getItem("kisan-glass") || ""; } catch (_) { /* decided anew */ }

  var PIECES = [
    [".site-header", "::before"],
    [".kh-hero .kh-pill"],
    [".kh-hero .kh-actions .kh-link"],
    [".kh-shot-tag"],
    [".kh-portrait-caption"],
    [".ab-photo figcaption"],
    [".nav-submenu"],
    [".sticky-cta"]
  ];
  var RIM = 18;     // px: width of the curved edge
  var BEND = 26;    // px: how far the outermost pixel looks inside
  var SVG = "http://www.w3.org/2000/svg";
  var defs = null;
  var count = 0;
  var lenses = [];  // { element, pseudo, filter, image, move, size }

  function make(name, attributes, parent) {
    var node = document.createElementNS(SVG, name);
    Object.keys(attributes).forEach(function (key) { node.setAttribute(key, attributes[key]); });
    parent.appendChild(node);
    return node;
  }

  /* The map: red = sideways, green = up and down, 128 = stay. */
  function drawMap(width, height, radius) {
    var canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    var pen = canvas.getContext("2d");
    var picture = pen.createImageData(width, height);
    var data = picture.data;
    var rim = Math.min(RIM, height / 2);
    for (var y = 0, i = 0; y < height; y++) {
      for (var x = 0; x < width; x++, i += 4) {
        var px = x + 0.5 - width / 2, py = y + 0.5 - height / 2;
        var qx = Math.abs(px) - width / 2 + radius, qy = Math.abs(py) - height / 2 + radius;
        var nx = 0, ny = 0, inside; // direction to the rim, distance from it
        if (qx > 0 && qy > 0) {
          var length = Math.sqrt(qx * qx + qy * qy);
          nx = qx / length; ny = qy / length; inside = radius - length;
        } else if (qx > qy) { nx = 1; inside = radius - qx; } else { ny = 1; inside = radius - qy; }
        var bend = 0;
        if (inside < rim) {
          var t = 1 - Math.max(0, inside) / rim;
          bend = 1 - Math.sqrt(1 - t * t); // a round edge
        }
        data[i] = 128 - (px < 0 ? -nx : nx) * bend * 127;
        data[i + 1] = 128 - (py < 0 ? -ny : ny) * bend * 127;
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }
    pen.putImageData(picture, 0, 0);
    return canvas.toDataURL();
  }

  function fit(lens) {
    var style = getComputedStyle(lens.element, lens.pseudo);
    var width = Math.round(lens.pseudo ? parseFloat(style.width) : lens.element.offsetWidth);
    var height = Math.round(lens.pseudo ? parseFloat(style.height) : lens.element.offsetHeight);
    if (!(width > 20 && height > 20) || root.classList.contains("nav-open")) return;
    var size = width + "x" + height;
    if (size === lens.size) return;
    lens.size = size;
    var radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, width / 2, height / 2);
    lens.image.setAttribute("width", width);
    lens.image.setAttribute("height", height);
    lens.image.setAttribute("href", drawMap(width, height, radius));
    lens.element.style.setProperty("--lens", "url(#" + lens.id + ")");
  }

  function addLenses() {
    var svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.position = "absolute";
    defs = make("defs", {}, svg);
    document.body.appendChild(svg);

    PIECES.forEach(function (piece) {
      [].forEach.call(document.querySelectorAll(piece[0]), function (element) {
        var id = "liquid-" + (++count);
        var filter = make("filter", { id: id, x: "0", y: "0", width: "1", height: "1", "color-interpolation-filters": "sRGB" }, defs);
        var image = make("feImage", { x: "0", y: "0", preserveAspectRatio: "none", result: "map" }, filter);
        make("feDisplacementMap", { "in": "SourceGraphic", in2: "map", scale: String(BEND * 2), xChannelSelector: "R", yChannelSelector: "G" }, filter);
        var lens = { id: id, element: element, pseudo: piece[1] || null, image: image, size: "" };
        lenses.push(lens);
        fit(lens);
      });
    });

    if ("ResizeObserver" in window) {
      var watcher = new ResizeObserver(function () { window.requestAnimationFrame(function () { lenses.forEach(fit); }); });
      lenses.forEach(function (lens) { watcher.observe(lens.element); });
    }
  }

  function removeLenses() {
    lenses.forEach(function (lens) { lens.element.style.removeProperty("--lens"); });
    lenses = [];
  }

  /* While the visitor scrolls, measure the time between pictures. Below about 35
     a second: first without the bending, then without the glass. */
  function watchSpeed() {
    var times = [], last = 0, sampling = false, idle = 0;
    function frame(now) {
      if (last) times.push(now - last);
      last = now;
      if (times.length >= 40) { judge(); return; }
      if (sampling) window.requestAnimationFrame(frame); else last = 0;
    }
    function judge() {
      var middle = times.sort(function (a, b) { return a - b; })[20];
      if (middle < 28) { window.removeEventListener("scroll", onScroll); return; }
      times = []; last = 0; sampling = false;
      if (lenses.length) { level = "flat"; removeLenses(); }
      else {
        level = "off";
        root.classList.remove("liquid");
        window.removeEventListener("scroll", onScroll);
      }
      try { sessionStorage.setItem("kisan-glass", level); } catch (_) { /* measured again next time */ }
    }
    function onScroll() {
      window.clearTimeout(idle);
      idle = window.setTimeout(function () { sampling = false; }, 120);
      if (!sampling) { sampling = true; last = 0; window.requestAnimationFrame(frame); }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  if (level !== "flat" && /Chrome\/\d/.test(agent)) addLenses();
  watchSpeed();
})();
