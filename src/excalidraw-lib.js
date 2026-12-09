/* Excalidraw icon libraries (.excalidrawlib) in TeachBoard.
 * A library item is converted to ONE TeachBoard shape of kind "xlib": it keeps a list of simple
 * drawing primitives ("prims") in its own coordinates (0..srcW, 0..srcH) and is drawn scaled
 * into the shape's box. Because it is an ordinary shape, moving, resizing, arrows (connectors),
 * a name underneath, undo, save and export all work like any other icon.
 * Lines are drawn clean (no hand-drawn wobble) to match the rest of TeachBoard.
 */
(function () {
  const TAU = Math.PI * 2;
  const FONT_OF = { 1: 'hand', 5: 'hand', 8: 'hand', 3: 'mono' }; // Excalidraw fontFamily -> TeachBoard font
  const round2 = (v) => Math.round(v * 100) / 100;

  // ---------- Parsing ----------
  // Returns [{ id, name, elements }] for both library formats (v1: library[][], v2: libraryItems[]).
  function parseLibrary(json, itemNames) {
    if (typeof json === 'string') json = JSON.parse(json);
    if (!json || (json.type && json.type !== 'excalidrawlib')) throw new Error('Not an Excalidraw library file');
    const raw = json.libraryItems || json.library;
    if (!Array.isArray(raw)) throw new Error('Not an Excalidraw library file');
    return raw.map((it, i) => {
      const elements = Array.isArray(it) ? it : it.elements || [];
      const name = (!Array.isArray(it) && it.name) || (itemNames && itemNames[i]) || '';
      return { id: (!Array.isArray(it) && it.id) || 'i' + i, name, elements: elements.filter((e) => e && !e.isDeleted) };
    }).filter((it) => it.elements.length);
  }

  // Absolute points of a linear element (line / arrow / freedraw / old "draw").
  const absPoints = (e) => (e.points || [[0, 0]]).map((p) => [e.x + p[0], e.y + p[1]]);
  function rotatePt(x, y, cx, cy, a) {
    if (!a) return [x, y];
    const c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  }
  // Centre used for rotation (Excalidraw rotates around the middle of the element's box).
  function centreOf(e) {
    if (e.points) {
      const p = absPoints(e);
      const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }
    return [e.x + (e.width || 0) / 2, e.y + (e.height || 0) / 2];
  }
  function cornersOf(e) {
    const [cx, cy] = centreOf(e);
    const pts = e.points ? absPoints(e) : [[e.x, e.y], [e.x + e.width, e.y], [e.x + e.width, e.y + e.height], [e.x, e.y + e.height]];
    return pts.map((p) => rotatePt(p[0], p[1], cx, cy, e.angle || 0));
  }

  const isTransparent = (c) => !c || c === 'transparent' || /^#[0-9a-f]{6}00$/i.test(c);
  const fillKind = (s) => (s === 'solid' ? 'solid' : s === 'cross-hatch' ? 'cross' : 'hatch');
  const isRound = (e) => !!(e.roundness || e.strokeSharpness === 'round');

  // ---------- Converting one library item ----------
  function itemToShape(item) {
    const els = item.elements;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of els) {
      const pad = (e.strokeWidth || 1) / 2;
      for (const [px, py] of cornersOf(e)) {
        x0 = Math.min(x0, px - pad); y0 = Math.min(y0, py - pad);
        x1 = Math.max(x1, px + pad); y1 = Math.max(y1, py + pad);
      }
    }
    if (x0 === Infinity) return null;
    const ox = x0, oy = y0;
    const prims = [];
    for (const e of els) {
      const [cx, cy] = centreOf(e);
      const p = {
        s: isTransparent(e.strokeColor) ? null : e.strokeColor,
        f: isTransparent(e.backgroundColor) ? null : e.backgroundColor,
        fs: fillKind(e.fillStyle),
        w: e.strokeWidth || 1,
        d: e.strokeStyle === 'dashed' ? 1 : e.strokeStyle === 'dotted' ? 2 : 0,
        o: e.opacity == null ? 1 : e.opacity / 100,
        a: round2(e.angle || 0),
        cx: round2(cx - ox), cy: round2(cy - oy),
      };
      const x = round2(e.x - ox), y = round2(e.y - oy), w = round2(e.width || 0), h = round2(e.height || 0);
      switch (e.type) {
        case 'rectangle':
          Object.assign(p, { t: 'rect', x, y, wd: w, ht: h, r: isRound(e) ? Math.min(32, Math.min(w, h) * 0.25) : 0 });
          break;
        case 'ellipse':
          Object.assign(p, { t: 'ellipse', x, y, wd: w, ht: h });
          break;
        case 'diamond':
          Object.assign(p, { t: 'diamond', x, y, wd: w, ht: h });
          break;
        case 'line': case 'arrow': case 'draw': case 'freedraw': {
          const pts = absPoints(e).map((q) => [round2(q[0] - ox), round2(q[1] - oy)]);
          const a = pts[0], b = pts[pts.length - 1];
          const closed = pts.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
          Object.assign(p, {
            t: 'path', pts, closed,
            smooth: e.type === 'freedraw' || e.type === 'draw' || (!e.elbowed && isRound(e) && pts.length > 2),
            sa: e.startArrowhead || null,
            ea: e.endArrowhead || (e.type === 'arrow' && e.endArrowhead === undefined ? 'arrow' : null),
          });
          if (e.type === 'freedraw') { p.w = (e.strokeWidth || 1) * 1.6; p.f = null; }
          if (!closed) p.f = null; // only closed lines are filled
          break;
        }
        case 'text':
          Object.assign(p, {
            t: 'text', x, y, wd: w, ht: h, text: e.text || e.originalText || '',
            size: e.fontSize || 20, font: FONT_OF[e.fontFamily] || 'sans',
            al: e.textAlign || 'left', lh: e.lineHeight || 1.25,
          });
          p.f = null;
          if (!p.s) p.s = '#1e1e1e';
          break;
        case 'image': case 'frame': case 'magicframe': case 'embeddable': case 'iframe':
          Object.assign(p, { t: 'rect', x, y, wd: w, ht: h, r: 0, f: '#e9ecef', fs: 'solid', s: '#adb5bd', d: 1 });
          break;
        default:
          continue;
      }
      prims.push(p);
    }
    const srcW = Math.max(1, round2(x1 - x0)), srcH = Math.max(1, round2(y1 - y0));
    // Unnamed items are searchable by the words written inside them (e.g. "Kafka").
    const name = item.name || prims.filter((p) => p.t === 'text').map((p) => p.text.replace(/\s+/g, ' ').trim()).join(' · ').slice(0, 60);
    return { type: 'shape', kind: 'xlib', name, prims, srcW, srcH, fill: 'none', size: 1.6, color: '#1d1d1f' };
  }

  // ---------- Drawing ----------
  function setDash(c, p) {
    if (p.d === 1) c.setLineDash([p.w * 4, p.w * 3]);
    else if (p.d === 2) c.setLineDash([p.w * 0.8, p.w * 2.4]);
    else c.setLineDash([]);
  }
  function smoothPath(c, pts, closed) {
    if (pts.length < 3) { c.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) c.lineTo(q[0], q[1]); return; }
    const n = pts.length;
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < n - 1; i++) {
      const p0 = i > 0 ? pts[i - 1] : closed ? pts[n - 2] : pts[0], p1 = pts[i], p2 = pts[i + 1];
      const p3 = i + 2 < n ? pts[i + 2] : closed ? pts[1] : p2;
      c.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
    }
  }
  function buildPath(p) {
    const path = new Path2D();
    if (p.t === 'rect') {
      if (p.r) path.roundRect(p.x, p.y, p.wd, p.ht, p.r); else path.rect(p.x, p.y, p.wd, p.ht);
    } else if (p.t === 'ellipse') {
      path.ellipse(p.x + p.wd / 2, p.y + p.ht / 2, Math.abs(p.wd / 2), Math.abs(p.ht / 2), 0, 0, TAU);
    } else if (p.t === 'diamond') {
      path.moveTo(p.x + p.wd / 2, p.y); path.lineTo(p.x + p.wd, p.y + p.ht / 2);
      path.lineTo(p.x + p.wd / 2, p.y + p.ht); path.lineTo(p.x, p.y + p.ht / 2); path.closePath();
    } else if (p.t === 'path') {
      if (p.smooth) smoothPath(path, p.pts, p.closed);
      else { path.moveTo(p.pts[0][0], p.pts[0][1]); for (const q of p.pts.slice(1)) path.lineTo(q[0], q[1]); }
      if (p.closed) path.closePath();
    }
    return path;
  }
  // Path2D objects are cached per primitive list (copies of an element share the same list).
  const pathCache = new WeakMap();
  function pathsFor(prims) {
    let paths = pathCache.get(prims);
    if (!paths) { paths = prims.map((p) => (p.t === 'text' ? null : buildPath(p))); pathCache.set(prims, paths); }
    return paths;
  }

  function hatch(c, path, p, box) {
    c.save();
    c.clip(path);
    c.strokeStyle = p.f;
    c.setLineDash([]);
    c.lineWidth = Math.max(0.5, p.w * 0.6);
    const gap = Math.max(4, p.w * 4);
    const { x, y, w, h } = box;
    const span = w + h;
    c.beginPath();
    for (let k = -h; k < span; k += gap) { c.moveTo(x + k, y + h); c.lineTo(x + k + h, y); }
    if (p.fs === 'cross') for (let k = -h; k < span; k += gap) { c.moveTo(x + k, y); c.lineTo(x + k + h, y + h); }
    c.stroke();
    c.restore();
  }
  function primBox(p) {
    if (p.t !== 'path') return { x: p.x, y: p.y, w: p.wd, h: p.ht };
    const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  function arrowhead(c, kind, from, to, w) {
    const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const L = Math.max(8, w * 6);
    c.setLineDash([]);
    if (kind === 'bar') {
      c.beginPath();
      c.moveTo(to[0] + Math.cos(a + Math.PI / 2) * L / 2, to[1] + Math.sin(a + Math.PI / 2) * L / 2);
      c.lineTo(to[0] - Math.cos(a + Math.PI / 2) * L / 2, to[1] - Math.sin(a + Math.PI / 2) * L / 2);
      c.stroke();
    } else if (kind === 'dot' || kind === 'circle' || kind === 'circle_outline') {
      c.beginPath(); c.arc(to[0] - Math.cos(a) * L * 0.3, to[1] - Math.sin(a) * L * 0.3, L * 0.3, 0, TAU);
      if (kind === 'circle_outline') c.stroke(); else c.fill();
    } else {
      c.beginPath();
      c.moveTo(to[0] - L * Math.cos(a - 0.4), to[1] - L * Math.sin(a - 0.4));
      c.lineTo(to[0], to[1]);
      c.lineTo(to[0] - L * Math.cos(a + 0.4), to[1] - L * Math.sin(a + 0.4));
      if (kind === 'triangle' || kind === 'diamond') { c.closePath(); c.fill(); }
      c.stroke();
    }
  }

  // Draws the primitives in item coordinates (the caller sets up the transform).
  function drawPrims(c, prims) {
    const paths = pathsFor(prims);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    prims.forEach((p, i) => {
      c.save();
      c.globalAlpha *= p.o;
      if (p.a) { c.translate(p.cx, p.cy); c.rotate(p.a); c.translate(-p.cx, -p.cy); }
      if (p.t === 'text') {
        const lines = String(p.text).split('\n');
        c.font = `${p.size}px ${TB.FONTS[p.font] || TB.FONTS.sans}`;
        c.fillStyle = p.s;
        c.textBaseline = 'top';
        c.textAlign = p.al === 'center' ? 'center' : p.al === 'right' ? 'right' : 'left';
        const tx = p.al === 'center' ? p.x + p.wd / 2 : p.al === 'right' ? p.x + p.wd : p.x;
        const lh = p.size * p.lh;
        lines.forEach((ln, k) => c.fillText(ln, tx, p.y + k * lh + (lh - p.size) / 2));
        c.restore();
        return;
      }
      const path = paths[i];
      if (p.f) {
        if (p.fs === 'solid') { c.fillStyle = p.f; c.fill(path); } else hatch(c, path, p, primBox(p));
      }
      if (p.s) {
        c.strokeStyle = p.s;
        c.fillStyle = p.s;
        c.lineWidth = p.w;
        setDash(c, p);
        c.stroke(path);
        if (p.t === 'path' && p.pts.length > 1) {
          const n = p.pts.length;
          if (p.ea) arrowhead(c, p.ea, p.pts[n - 2], p.pts[n - 1], p.w);
          if (p.sa) arrowhead(c, p.sa, p.pts[1], p.pts[0], p.w);
        }
      }
      c.restore();
    });
  }

  // Draws a whole item into the box g = { x, y, w, h }.
  function drawItem(c, el, g) {
    c.save();
    c.setLineDash([]);
    c.translate(g.x, g.y);
    c.scale(g.w / el.srcW, g.h / el.srcH);
    drawPrims(c, el.prims);
    c.restore();
  }

  // Thumbnail for the Library panel: the item fitted and centred in a square canvas.
  function drawThumb(canvas, shape, px = 64, dark = false) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(px * dpr);
    canvas.style.width = canvas.style.height = px + 'px';
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    c.clearRect(0, 0, px, px);
    const pad = 4, s = Math.min((px - pad * 2) / shape.srcW, (px - pad * 2) / shape.srcH);
    const w = shape.srcW * s, h = shape.srcH * s;
    if (dark) { c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(0, 0, px, px, 8); c.fill(); }
    drawItem(c, shape, { x: (px - w) / 2, y: (px - h) / 2, w, h });
  }

  TB.registerShapes({
    xlib: {
      name: 'Library icon',
      labelBelow: true,
      solidHit: true,
      keepAspect: true,
      draw: (c, g, el) => { if (el.prims) drawItem(c, el, g); },
    },
  }, [], { xlib: [100, 100] });

  window.XLib = { parseLibrary, itemToShape, drawItem, drawThumb };
})();
