// The full subject graph at /tags/#graph. Mounted by static/tags.js via
// WikiGraph.mount(); the model, layout, palette and draw primitives live in
// static/graph-core.js.
//
// Interaction model — a map:
//   • the camera really zooms and pans (wheel at the cursor, drag, pinch)
//   • level of detail follows the camera: zoomed out, each section is one
//     vertex; as the vertices get room on screen, sections split into
//     subsections and finally pages. The split is a tween between two
//     precomputed arrangements, never a live re-simulation, so nothing jitters.
//   • click selects (details panel), double-click opens a page, clicking a
//     section flies into it; search, multi-tag filter and focus mode on top.
// State that is worth linking to (selection, tags, focus, coloring) is kept
// in the hash: #graph?sel=ai/ml&tags=entropy,week-5&mode=all&focus=1
(function () {
  'use strict';

  var G = window.WikiGraph;
  if (!G) return;

  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  function text(tag, cls, s) { var e = el(tag, cls); e.textContent = s; return e; }
  function btn(cls, label, title) {
    var b = el('button', cls); b.type = 'button';
    if (label) b.textContent = label;
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    return b;
  }
  var ICONS = {
    plus: '<path d="M8 3v10M3 8h10"/>',
    minus: '<path d="M3 8h10"/>',
    fit: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
    reset: '<path d="M3 8a5 5 0 1 0 1.5-3.6"/><path d="M3 2.5v3h3"/>',
    full: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/><rect x="5.5" y="5.5" width="5" height="5" rx="1"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    search: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2L13.5 13.5"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" ' +
           'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
           ICONS[name] + '</svg>';
  }
  function iconBtn(cls, name, title) { var b = btn(cls, null, title); b.innerHTML = icon(name); return b; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  // Pixels of screen a vertex needs before it is shown: a section opens once
  // its children would sit this far apart. HYST keeps a section from
  // flickering open and shut at the boundary.
  var NEED = 52, HYST = 1.12;

  function mount(container, pages, sections, params, onState) {
    params = params || {};
    var wrap = el('div', 'tag-graph');
    container.appendChild(wrap);
    var noop = function () {};

    if (pages.length < 2) {
      wrap.appendChild(text('p', 'tag-note', 'Tag at least two pages to see the graph.'));
      return noop;
    }
    var m = G.model(pages, sections);
    if (!m.base.length) {
      wrap.appendChild(text('p', 'tag-note', 'No two pages share a tag yet, so there are no ' +
                            'connections to draw. Reuse a tag across pages to link them.'));
      return noop;
    }

    // ── Layout and level of detail ──
    var lay = G.layout(m);
    var LX = Float64Array.from(lay.x), LY = Float64Array.from(lay.y);

    // Every section that can stand in for pages: key -> {d, leaves}. A
    // section's own index page (key "ai" under section "ai") belongs to it.
    var GROUPS = {};
    m.leaves.forEach(function (l) {
      for (var d = 1; d < l.seg.length; d++) {
        var k = l.seg.slice(0, d).join('/');
        (GROUPS[k] = GROUPS[k] || { key: k, d: d, leaves: [] }).leaves.push(l);
      }
    });
    m.leaves.forEach(function (l) { if (GROUPS[l.key]) GROUPS[l.key].leaves.push(l); });
    var GKEYS = Object.keys(GROUPS).sort(function (a, b) { return GROUPS[a].d - GROUPS[b].d || (a < b ? -1 : 1); });

    // When does a section open? When its children — subsections and pages,
    // at their resting centroids — would sit NEED px apart on screen. So big,
    // spread-out sections open first and dense knots last, like a map
    // revealing street names district by district. sib[key] remembers the
    // spacing among a vertex's siblings, which caps how big it is drawn.
    function centroid(ls) {
      var x = 0, y = 0;
      ls.forEach(function (l) { x += lay.x[l.i]; y += lay.y[l.i]; });
      return { x: x / ls.length, y: y / ls.length };
    }
    function childrenOf(ls, d) {
      var ch = {};
      ls.forEach(function (l) {
        var k = l.seg.length > d ? l.seg.slice(0, d + 1).join('/') : l.key;
        (ch[k] = ch[k] || []).push(l);
      });
      return Object.keys(ch).map(function (k) { var c = centroid(ch[k]); c.key = k; return c; });
    }
    var openAt = {}, sib = {};
    var tops = childrenOf(m.leaves, 0);
    var topSp = G.spacing(tops);
    tops.forEach(function (c) { sib[c.key] = topSp; });
    GKEYS.forEach(function (k) {
      var g = GROUPS[k], ch = childrenOf(g.leaves, g.d), sp = G.spacing(ch);
      ch.forEach(function (c) { sib[c.key] = sp; });
      // One page, or one child: nothing to hide, so it is always open.
      openAt[k] = (g.leaves.length < 2 || ch.length < 2) ? 0 : NEED / sp;
    });
    // A child section can never open before its parent.
    GKEYS.forEach(function (k) {
      var seg = k.split('/');
      if (seg.length > 1) openAt[k] = Math.max(openAt[k], openAt[seg.slice(0, -1).join('/')] || 0);
    });
    var fullScale = GKEYS.reduce(function (mx, k) { return Math.max(mx, openAt[k]); }, 0) * HYST * 1.05;
    function leafScale(l) {
      var sc = 0;
      for (var d = 1; d < l.seg.length; d++) sc = Math.max(sc, openAt[l.seg.slice(0, d).join('/')] || 0);
      return sc * HYST * 1.05;
    }

    // The set of open sections at scale SC, with hysteresis against OPEN.
    function openFor(sc, open) {
      var out = {};
      GKEYS.forEach(function (k) {
        var seg = k.split('/');
        if (seg.length > 1 && !out[seg.slice(0, -1).join('/')]) return;
        var t = openAt[k];
        if (open && open[k] ? sc >= t / HYST : sc >= t * HYST) out[k] = true;
      });
      return out;
    }
    var CACHE = {};
    function viewFor(open) {
      var sig = Object.keys(open).sort().join('|');
      if (!CACHE[sig]) {
        CACHE[sig] = G.openView(m, open);
        CACHE[sig].sig = sig;
        CACHE[sig].open = open;
      }
      G.positions(CACHE[sig], LX, LY);
      return CACHE[sig];
    }
    function repositionAll() {
      Object.keys(CACHE).forEach(function (k) { G.positions(CACHE[k], LX, LY); });
    }
    var leafByKey = {};
    m.leaves.forEach(function (l) { leafByKey[l.key] = l; });

    // ── State ──
    var S = (params.tags || []).filter(function (t) { return m.byTag[t]; }); // selected tags, in order
    var mode = params.mode === 'all' ? 'all' : 'any';
    var colorBy = params.color === 'tags' ? 'tags' : 'section';
    var selKey = null;
    var focusDepth = 0;                         // 0 off, 1 or 2 hops
    var focusSet = null;
    var dragged = false;
    var reduce = G.reducedMotion();

    // ── DOM ──
    var meta = text('p', 'tag-note graph-meta',
      m.leaves.length + ' pages · ' + m.base.length + ' links between them · ' +
      Object.keys(m.byTag).length + ' tags');
    wrap.appendChild(meta);

    var toolbar = el('div', 'graph-toolbar');
    // Search
    var searchBox = el('div', 'graph-search');
    var searchIcon = el('span', 'graph-search-icon'); searchIcon.innerHTML = icon('search');
    var search = el('input', 'graph-search-input');
    search.type = 'search';
    search.placeholder = 'Find a page or section…  ( / )';
    search.setAttribute('aria-label', 'Find a page or section in the graph');
    search.setAttribute('autocomplete', 'off');
    search.setAttribute('role', 'combobox');
    search.setAttribute('aria-expanded', 'false');
    var results = el('div', 'graph-results');
    results.setAttribute('role', 'listbox');
    results.hidden = true;
    searchBox.appendChild(searchIcon);
    searchBox.appendChild(search);
    searchBox.appendChild(results);
    toolbar.appendChild(searchBox);

    // Tag filter controls
    var filterRow = el('div', 'graph-filter');
    var tagFilter = el('input', 'graph-tag-filter');
    tagFilter.type = 'search';
    tagFilter.placeholder = 'Filter tags…';
    tagFilter.setAttribute('aria-label', 'Filter the tag list');
    filterRow.appendChild(tagFilter);

    function segmented(label, opts, get, set) {
      var g = el('div', 'graph-seg');
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', label);
      g.appendChild(text('span', 'graph-seg-label', label));
      var bs = opts.map(function (o) {
        var b = btn('graph-seg-btn', o[1]);
        b.addEventListener('click', function () { set(o[0]); sync(); });
        g.appendChild(b);
        return b;
      });
      function sync() {
        bs.forEach(function (b, i) {
          var on = get() === opts[i][0];
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      sync();
      g.sync = sync;
      return g;
    }
    var modeSeg = segmented('Match', [['any', 'Any'], ['all', 'All']],
      function () { return mode; },
      function (v) { mode = v; filterChanged(); });
    var colorSeg = segmented('Color', [['section', 'Section'], ['tags', 'Tags']],
      function () { return colorBy; },
      function (v) { colorBy = v; filterChanged(); });
    filterRow.appendChild(modeSeg);
    filterRow.appendChild(colorSeg);
    var clearTags = btn('graph-clear', 'Clear', 'Clear the selected tags');
    clearTags.addEventListener('click', function () { S = []; filterChanged(); });
    filterRow.appendChild(clearTags);
    toolbar.appendChild(filterRow);
    wrap.appendChild(toolbar);

    var bar = el('div', 'graph-tags');
    wrap.appendChild(bar);

    var legend = el('div', 'graph-legend');
    wrap.appendChild(legend);
    var stage = el('div', 'graph-stage');
    var canvas = el('canvas', 'graph-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Graph of wiki pages linked by shared tags');
    var tip = el('div', 'graph-tip'); tip.hidden = true;
    var status = el('div', 'graph-status');
    var panel = el('aside', 'graph-panel'); panel.hidden = true;
    panel.setAttribute('aria-label', 'Selected page details');
    stage.appendChild(canvas);
    stage.appendChild(status);
    stage.appendChild(tip);
    stage.appendChild(panel);

    var controls = el('div', 'graph-zoom');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Graph view controls');
    var bIn = iconBtn('graph-zoom-btn', 'plus', 'Zoom in (+)');
    var bOut = iconBtn('graph-zoom-btn', 'minus', 'Zoom out (−)');
    var bFit = iconBtn('graph-zoom-btn', 'fit', 'Fit everything (0)');
    var bReset = iconBtn('graph-zoom-btn', 'reset', 'Undo dragged positions');
    var bFull = iconBtn('graph-zoom-btn', 'full', 'Full screen');
    [bIn, bOut, bFit, bReset, bFull].forEach(function (b) { controls.appendChild(b); });
    stage.appendChild(controls);
    wrap.appendChild(stage);

    wrap.appendChild(text('p', 'graph-hint',
      'Scroll or pinch to zoom: sections split into their pages as you go in · ' +
      'click for details, double-click a page to open it · drag to pan or move things · ' +
      'press / to search, Esc to clear'));

    var ctx = canvas.getContext('2d');
    var colors = G.palette();

    // ── Camera ──
    var W = 0, H = 0, s = 1, tx = 0, ty = 0, sFit = 1, sMin = 0.2, sMax = 6;
    var cur = null;   // the view (cut) on screen
    var fly = null, tw = null, intro = null;
    var hover = null, hoverEdge = null;
    var raf = null;

    function bbox(leaves) {
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      leaves.forEach(function (l) {
        var r = G.leafRadius(l) + 20;
        x0 = Math.min(x0, LX[l.i] - r); x1 = Math.max(x1, LX[l.i] + r);
        y0 = Math.min(y0, LY[l.i] - r); y1 = Math.max(y1, LY[l.i] + r + 14);
      });
      return { x0: x0, y0: y0, x1: x1, y1: y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
    }
    // The camera that fits B; padding leaves room for the overlays.
    // The part of the stage the details panel leaves free: a drawer on the
    // right on wide screens, a bottom sheet on narrow ones.
    function freeArea() {
      if (!panelOpen()) return { x0: 0, y0: 0, x1: W, y1: H };
      if (W > 768) return { x0: 0, y0: 0, x1: (panel.offsetLeft || W - 360) - 8, y1: H };
      return { x0: 0, y0: 0, x1: W, y1: H - Math.min(panel.offsetHeight + 12, H * 0.6) };
    }
    function fitCam(b, maxS) {
      var f = freeArea(), pad = 40;
      var sc = Math.min((f.x1 - f.x0 - pad * 2) / Math.max(b.x1 - b.x0, 1),
                        (f.y1 - f.y0 - pad * 2) / Math.max(b.y1 - b.y0, 1));
      sc = clamp(Math.min(sc, maxS || Infinity), sMin, sMax);
      return { s: sc, cx: b.cx, cy: b.cy, sx: (f.x0 + f.x1) / 2, sy: (f.y0 + f.y1) / 2 };
    }
    function camCenter() { return { cx: (W / 2 - tx) / s, cy: (H / 2 - ty) / s }; }

    function flyTo(cam, dur) {
      var c0 = camCenter();
      var sx = cam.sx === undefined ? W / 2 : cam.sx;
      var sy = cam.sy === undefined ? H / 2 : cam.sy;
      // Convert "world point cam.cx/cy at screen (sx, sy)" into a view center.
      var target = { s: clamp(cam.s, sMin, sMax) };
      target.cx = cam.cx + (W / 2 - sx) / target.s;
      target.cy = cam.cy + (H / 2 - sy) / target.s;
      if (reduce || !dur) {
        s = target.s; tx = W / 2 - target.cx * s; ty = H / 2 - target.cy * s;
        fly = null; afterCamera(); return;
      }
      fly = { t0: now(), dur: dur, a: { s: s, cx: c0.cx, cy: c0.cy }, b: target };
      render();
    }
    function stepFly(t) {
      var k = clamp((t - fly.t0) / fly.dur, 0, 1), e = G.ease(k);
      var a = fly.a, b = fly.b;
      s = Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * e);
      var cx = a.cx + (b.cx - a.cx) * e, cy = a.cy + (b.cy - a.cy) * e;
      tx = W / 2 - cx * s; ty = H / 2 - cy * s;
      if (k >= 1) fly = null;
      afterCamera(true);
    }
    function zoomAt(px, py, ns) {
      ns = clamp(ns, sMin, sMax);
      var wx = (px - tx) / s, wy = (py - ty) / s;
      s = ns; tx = px - wx * s; ty = py - wy * s;
      afterCamera();
    }
    function afterCamera(inFrame) {
      var open = openFor(s, cur.open);
      var sig = Object.keys(open).sort().join('|');
      if (sig !== cur.sig) setView(viewFor(open));
      updateControls();
      if (!inFrame) render();
    }

    // ── Level transitions ──
    // Nodes keep a "display" position/alpha. A change of cut builds a list of
    // items, each easing from where it is drawn now to where it belongs.
    var disp = {};
    function ancestorIn(view, key) {
      var seg = key.split('/');
      for (var i = seg.length - 1; i >= 1; i--) {
        var k = seg.slice(0, i).join('/');
        if (view.byKey[k]) return view.byKey[k];
      }
      return null;
    }
    function setView(B) {
      var A = cur;
      cur = B;
      hover = null; hoverEdge = null; tip.hidden = true;
      updateStatus();
      if (reduce) { tw = null; return; }
      // Where things are drawn right now: only differs from their resting
      // place if this change interrupts a tween still in flight.
      disp = {};
      if (last && !last.live) {
        last.items.forEach(function (o) { disp[o.n.key] = { x: o.x, y: o.y, a: o.a }; });
      }
      var items = [];
      var here = function (n) { return disp[n.key] || { x: n.x, y: n.y, a: 1 }; };
      B.nodes.forEach(function (n) {
        var it = { n: n, view: 'B', to: n, ta: 1 };
        if (A.byKey[n.key]) {                       // in both: glide (it may have been mid-tween)
          var d = here(n); it.fx = d.x; it.fy = d.y; it.fa = d.a;
        } else {
          var anc = ancestorIn(A, n.key);
          if (anc) { var p = here(anc); it.fx = p.x; it.fy = p.y; it.fa = 0; }   // splitting out
          else { it.fx = n.x; it.fy = n.y; it.fa = 0; }                           // a group forming
        }
        items.push(it);
      });
      A.nodes.forEach(function (n) {
        if (B.byKey[n.key]) return;
        var d = here(n), anc = ancestorIn(B, n.key);
        // Merging into a group: slide into it and fade. Splitting: stay put and fade.
        items.push({ n: n, view: 'A', fx: d.x, fy: d.y, fa: d.a, to: anc || n, ta: 0 });
      });
      tw = { t0: now(), dur: 520, A: A, B: B, items: items };
      render();
    }

    // The frame's drawable items: [{n, x, y, a, view}] and edge sets.
    function frameItems(t) {
      var out = [], pos = {};
      if (tw) {
        var k = clamp((t - tw.t0) / tw.dur, 0, 1), e = G.ease(k);
        tw.items.forEach(function (it) {
          var x = it.fx + (it.to.x - it.fx) * e, y = it.fy + (it.to.y - it.fy) * e;
          var a = it.fa + (it.ta - it.fa) * e;
          var o = { n: it.n, x: x, y: y, a: a, view: it.view };
          out.push(o);
          pos[it.view + it.n.key] = o;
        });
        var edges = [];
        tw.A.edges.forEach(function (ed) {
          var pa = pos['A' + tw.A.nodes[ed.a].key] || pos['B' + tw.A.nodes[ed.a].key];
          var pb = pos['A' + tw.A.nodes[ed.b].key] || pos['B' + tw.A.nodes[ed.b].key];
          if (pa && pb) edges.push({ e: ed, p: pa, q: pb, a: 1 - e });
        });
        tw.B.edges.forEach(function (ed) {
          edges.push({ e: ed, p: pos['B' + tw.B.nodes[ed.a].key], q: pos['B' + tw.B.nodes[ed.b].key], a: e });
        });
        if (k >= 1) tw = null;
        return { items: out, edges: edges, live: false };
      }
      var V = cur;
      V.nodes.forEach(function (n) { var o = { n: n, x: n.x, y: n.y, a: 1, view: 'B' }; out.push(o); pos[n.key] = o; });
      return {
        items: out, live: true,
        edges: V.edges.map(function (ed) {
          return { e: ed, p: pos[V.nodes[ed.a].key], q: pos[V.nodes[ed.b].key], a: 1 };
        })
      };
    }

    // ── Filters, focus, selection ──
    function match(tags) {
      if (!S.length) return true;
      if (mode === 'all') return S.every(function (t) { return tags.indexOf(t) !== -1; });
      return S.some(function (t) { return tags.indexOf(t) !== -1; });
    }
    function lit(n) {
      if (n._litStamp === stamp) return n._lit;
      var v = (!S.length || n.members.some(function (l) { return match(l.tags); })) &&
              (!focusSet || n.members.some(function (l) { return focusSet[l.i]; }));
      n._litStamp = stamp; n._lit = v;
      return v;
    }
    var stamp = 0;
    function selRel(n) {
      if (!selKey) return 0;
      if (n.key === selKey) return 2;
      if (n.key.indexOf(selKey + '/') === 0 || selKey.indexOf(n.key + '/') === 0) return 1;
      return 0;
    }
    function computeFocus() {
      focusSet = null;
      var l = selKey && leafByKey[selKey];
      if (!focusDepth || !l) return;
      focusSet = {}; focusSet[l.i] = true;
      var frontier = [l.i];
      for (var d = 0; d < focusDepth; d++) {
        var next = [];
        frontier.forEach(function (i) {
          m.adj[i].forEach(function (x) { if (!focusSet[x.j]) { focusSet[x.j] = true; next.push(x.j); } });
        });
        frontier = next;
      }
    }

    function tagHue(t) {
      var i = S.indexOf(t);
      return (i >= 0 && i < 8) ? colors.hues[i] : colors.other;
    }
    // A vertex's fill, and the extra ring arcs in tag-color mode.
    function nodeColors(n) {
      if (colorBy === 'tags' && S.length) {
        var carried = S.filter(function (t) { return n.tagCount[t]; });
        if (!carried.length) return { fill: colors.border, arcs: null };
        return { fill: tagHue(carried[0]), arcs: carried.length > 1 ? carried.map(tagHue) : null };
      }
      return { fill: G.sectionColor(m, colors, n.top), arcs: null };
    }

    // ── Geometry ──
    function zf() { return clamp(Math.pow(s / sFit, 0.28), 0.8, 1.7); }
    function radius(n) {
      var r = n.leaf ? (4.5 + 1.7 * Math.sqrt(n.deg)) * zf()
                     : (7.5 + 3.3 * Math.sqrt(n.members.length)) * clamp(zf(), 0.9, 1.3);
      var sp = sib[n.key];
      if (sp && isFinite(sp)) r = Math.min(r, Math.max(n.leaf ? 3.5 : 8, 0.36 * sp * s));
      return r;
    }
    function X(x) { return x * s + tx; }
    function Y(y) { return y * s + ty; }

    // ── Drawing ──
    var last = null;   // last frame's items, for hit testing
    function drawGrid() {
      var sp = 40 * s;
      while (sp < 22) sp *= 2;
      while (sp > 44) sp /= 2;
      var ox = ((tx % sp) + sp) % sp, oy = ((ty % sp) + sp) % sp;
      ctx.fillStyle = colors.grid;
      ctx.globalAlpha = colors.dark ? 0.55 : 0.9;
      ctx.beginPath();
      for (var x = ox; x < W; x += sp) {
        for (var y = oy; y < H; y += sp) ctx.rect(x - 0.7, y - 0.7, 1.4, 1.4);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function drawHulls(F, placer) {
      var byTop = {};
      F.items.forEach(function (o) {
        if (o.a < 0.05) return;
        (byTop[o.n.top] = byTop[o.n.top] || []).push(o);
      });
      var filtering = S.length || focusSet;
      var labels = [];
      Object.keys(byTop).forEach(function (top) {
        var os = byTop[top];
        if (os.length < 2) return;
        var pts = [], minY = Infinity, sx = 0, a = 0, anyLit = false;
        os.forEach(function (o) {
          var r = radius(o.n) + 16, cx = X(o.x), cy = Y(o.y);
          for (var k = 0; k < 10; k++) {
            var ang = k / 10 * Math.PI * 2;
            pts.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
          }
          minY = Math.min(minY, cy - r);
          sx += cx; a = Math.max(a, o.a);
          if (lit(o.n)) anyLit = true;
        });
        var hue = G.sectionColor(m, colors, top);
        var dim = filtering && !anyLit ? 0.35 : 1;
        var h = G.hull(pts);
        ctx.globalAlpha = a * dim;
        G.blobPath(ctx, h);
        ctx.fillStyle = G.rgba(hue, colors.dark ? 0.1 : 0.075);
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = G.rgba(hue, colors.dark ? 0.35 : 0.3);
        ctx.stroke();
        labels.push({ top: top, x: sx / os.length, y: minY - 4, n: os.length, a: a * dim, hue: hue });
      });
      // Section names over each blob: text tokens for the words, the hue only
      // on the dot beside them. Biggest first wins contested space.
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      labels.sort(function (p, q2) { return q2.n - p.n; }).forEach(function (lb) {
        // Only for clusters actually in view: a name clamped to the edge
        // would point at nothing.
        if (lb.x < 0 || lb.x > W || lb.y < 0 || lb.y > H) return;
        var name = G.label(m, lb.top).toUpperCase();
        var w = ctx.measureText(name).width + 14;
        var x = clamp(lb.x - w / 2, 6, W - w - 6), y = clamp(lb.y - 8, 10, H - 10);
        var box = [x - 4, y - 9, x + w + 4, y + 9];
        if (!placer.fits(box)) return;
        placer.add(box);
        ctx.globalAlpha = lb.a * 0.95;
        ctx.fillStyle = lb.hue;
        ctx.beginPath(); ctx.arc(x + 4, y, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = lb.a * 0.8;
        G.haloText(ctx, name, x + 12, y, colors.muted, colors.stage);
      });
      ctx.globalAlpha = 1;
    }

    function neighborsOf(n) {
      var near = {}; near[n.key] = true;
      cur.edges.forEach(function (e) {
        var A = cur.nodes[e.a], B = cur.nodes[e.b];
        if (A === n) near[B.key] = true;
        if (B === n) near[A.key] = true;
      });
      return near;
    }

    function draw(t) {
      stamp++;
      ctx.clearRect(0, 0, W, H);
      drawGrid();
      var F = frameItems(t);
      last = F;
      var introK = intro ? clamp((t - intro) / 900, 0, 1) : 1;
      if (introK >= 1) intro = null;

      var near = hover && F.live ? neighborsOf(hover) : null;
      var filtering = !!(S.length || focusSet);
      function emph(n) {
        if (near) return near[n.key] ? 1 : 0;
        return lit(n) ? 1 : 0;
      }
      var placer = new G.Placer(W, H);
      drawHulls(F, placer);

      // Edges.
      var bendBase = 0.13;
      F.edges.forEach(function (E) {
        if (!E.p || !E.q || E.a < 0.01) return;
        var A = E.p.n, B = E.q.n, e = E.e;
        var ax = X(E.p.x), ay = Y(E.p.y), bx = X(E.q.x), by = Y(E.q.y);
        var c = G.ctrl(ax, ay, bx, by, bendBase);
        var on, alpha;
        if (near) {
          on = (A === hover || B === hover);
          alpha = on ? 0.9 : 0.05;
        } else if (hoverEdge === e) {
          on = true; alpha = 1;
        } else {
          on = emph(A) && emph(B);
          alpha = on ? (filtering ? 0.75 : (colors.dark ? 0.5 : 0.42) * clamp(0.12 + e.spec * 0.9, 0.12, 1)) : 0.05;
        }
        alpha *= E.a * Math.min(E.p.a, E.q.a) * introK;
        if (alpha < 0.01) return;
        var w = Math.min(6, 0.8 + Math.sqrt(e.spec) * 1.5) * (hoverEdge === e ? 1.6 : 1);
        var stroke;
        if (colorBy === 'tags' && S.length) {
          stroke = on && filtering ? colors.accent : colors.muted;
        } else if (A.top === B.top) {
          stroke = G.sectionColor(m, colors, A.top);
        } else {
          var gr = ctx.createLinearGradient(ax, ay, bx, by);
          gr.addColorStop(0, G.sectionColor(m, colors, A.top));
          gr.addColorStop(1, G.sectionColor(m, colors, B.top));
          stroke = gr;
        }
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = w;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(c.x, c.y, bx, by);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;

      // Nodes: dim first, emphasised on top, hovered/selected last.
      var order = F.items.slice().sort(function (p, q2) {
        var sp = (p.n === hover ? 4 : 0) + selRel(p.n) + emph(p.n);
        var sq = (q2.n === hover ? 4 : 0) + selRel(q2.n) + emph(q2.n);
        return sp - sq;
      });
      var cx0 = W / 2, cy0 = H / 2, maxD = Math.sqrt(cx0 * cx0 + cy0 * cy0);
      order.forEach(function (o) {
        var n = o.n, x = X(o.x), y = Y(o.y);
        if (x < -60 || y < -60 || x > W + 60 || y > H + 60) return;
        var grow = 1;
        if (introK < 1) {
          var dl = Math.sqrt((x - cx0) * (x - cx0) + (y - cy0) * (y - cy0)) / maxD * 0.45;
          grow = G.easeOutBack(clamp((introK - dl) / 0.55, 0, 1));
          if (grow <= 0) return;
        }
        var r = radius(n) * grow;
        var on = emph(n), sel = selRel(n);
        var a = o.a * (on || sel ? 1 : (focusSet ? 0.1 : 0.2));
        if (a < 0.01) return;
        var c = nodeColors(n);
        ctx.globalAlpha = a;

        if (n === hover || sel === 2) {
          ctx.shadowColor = G.rgba(c.fill, 0.75);
          ctx.shadowBlur = 18;
        }
        if (!n.leaf) {
          // A group: a soft outer halo ring reading as "more inside".
          ctx.beginPath();
          ctx.arc(x, y, r + 3.5, 0, Math.PI * 2);
          ctx.fillStyle = G.rgba(c.fill, 0.18);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = c.fill;
        ctx.fill();
        ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
        ctx.lineWidth = 2;
        ctx.strokeStyle = colors.stage;
        ctx.stroke();

        if (c.arcs) {
          var seg = Math.PI * 2 / c.arcs.length;
          ctx.lineWidth = 3;
          c.arcs.forEach(function (h, i) {
            ctx.beginPath();
            ctx.arc(x, y, r + 3.5, -Math.PI / 2 + i * seg + 0.12, -Math.PI / 2 + (i + 1) * seg - 0.12);
            ctx.strokeStyle = h;
            ctx.stroke();
          });
        }
        if (!n.leaf && r >= 11) {
          ctx.fillStyle = colors.stage;
          ctx.font = '700 ' + (r >= 16 ? 11 : 10) + 'px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(n.members.length), x, y + 0.5);
        }
        if (sel) {
          ctx.beginPath();
          ctx.arc(x, y, r + (c.arcs ? 8 : 5), 0, Math.PI * 2);
          ctx.lineWidth = sel === 2 ? 2.2 : 1.2;
          ctx.strokeStyle = colors.heading;
          ctx.setLineDash(sel === 2 ? [] : [3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        o.r = r; o.sx = x; o.sy = y;
      });
      ctx.globalAlpha = 1;

      // Labels: forced for hover/selection, then by importance; collisions dropped
      // (still one hover away in the tooltip).
      if (introK > 0.6) drawLabels(F, placer, emph, near);
    }

    function drawLabels(F, placer, emph, near) {
      var rank = function (o) {
        var n = o.n;
        var p = (n === hover ? 1e7 : 0) + (selRel(n) === 2 ? 1e6 : 0) + (near && near[n.key] ? 1e5 : 0);
        return p + n.deg + (n.leaf ? 0 : 6 + n.members.length * 2);
      };
      var cand = F.items.filter(function (o) {
        return o.a >= 0.6 && o.sx !== undefined && (emph(o.n) || selRel(o.n) === 2);
      }).sort(function (p, q2) { return rank(q2) - rank(p); });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      cand.forEach(function (o) {
        var n = o.n, forced = n === hover || selRel(n) === 2;
        var fs = n.leaf ? 11.5 : 12.5;
        ctx.font = (n.leaf ? (forced ? '600 ' : '') : '600 ') + fs + 'px system-ui, -apple-system, sans-serif';
        var lbl = G.truncate(n.page, n.leaf ? 28 : 32);
        if (!n.leaf && o.r < 11) lbl += ' · ' + n.members.length;
        var w = ctx.measureText(lbl).width;
        var top = o.sy + o.r + 4;
        var box = [o.sx - w / 2 - 2, top - 1, o.sx + w / 2 + 2, top + fs + 3];
        if (!forced && !placer.fits(box)) return;
        if (forced && (box[0] < 0 || box[2] > W || box[3] > H)) return;
        placer.add(box);
        ctx.globalAlpha = o.a;
        G.haloText(ctx, lbl, o.sx, top, forced ? colors.heading : colors.text, colors.stage);
      });
      ctx.globalAlpha = 1;
    }

    function frame() {
      raf = null;
      var t = now();
      if (fly) stepFly(t);
      draw(t);
      // One more frame after a tween ends, so the settled (hit-testable) view is on record.
      if (fly || tw || intro || (last && !last.live)) render();
    }
    function render() { if (!raf && W) raf = window.requestAnimationFrame(frame); }

    // ── Hit testing ──
    function nodeAt(px, py) {
      if (!last || !last.live) return null;
      var best = null, bd = Infinity;
      last.items.forEach(function (o) {
        if (o.sx === undefined) return;
        var dx = o.sx - px, dy = o.sy - py, d = Math.sqrt(dx * dx + dy * dy);
        if (d <= o.r + 5 && d < bd) { best = o.n; bd = d; }
      });
      return best;
    }
    function edgeAt(px, py) {
      if (!last || !last.live) return null;
      var best = null, bd = 6;
      last.edges.forEach(function (E) {
        if (!E.p || !E.q || E.p.sx === undefined || E.q.sx === undefined) return;
        if (!(lit(E.p.n) && lit(E.q.n))) return;
        var c = G.ctrl(E.p.sx, E.p.sy, E.q.sx, E.q.sy, 0.13);
        var d = G.curveDist(px, py, E.p.sx, E.p.sy, c.x, c.y, E.q.sx, E.q.sy);
        if (d < bd) { bd = d; best = E; }
      });
      return best;
    }

    // ── Tooltip ──
    function chipsInto(box, tags, counts, max) {
      var chips = el('div', 'graph-tip-tags');
      tags.slice(0, max).forEach(function (t) {
        var c = text('span', 'page-tag', counts ? t + ' ' + counts[t] : t);
        if (S.indexOf(t) !== -1) c.classList.add('is-on');
        chips.appendChild(c);
      });
      if (tags.length > max) chips.appendChild(text('span', 'graph-tip-more', '+' + (tags.length - max)));
      box.appendChild(chips);
    }
    function showTip(px, py, build) {
      tip.innerHTML = '';
      build(tip);
      tip.hidden = false;
      var tw2 = tip.offsetWidth || 200, th = tip.offsetHeight || 60;
      var x = px + 16, y = py + 16;
      if (x + tw2 > W - 6) x = px - tw2 - 12;
      if (y + th > H - 6) y = py - th - 12;
      tip.style.left = clamp(x, 6, W - tw2 - 6) + 'px';
      tip.style.top = clamp(y, 6, H - th - 6) + 'px';
    }
    function nodeTip(n, px, py) {
      showTip(px, py, function (b) {
        if (n.leaf) {
          var c = G.crumb(n.href, m.sections);
          if (c) b.appendChild(text('div', 'graph-tip-crumb', c));
        } else {
          b.appendChild(text('div', 'graph-tip-crumb', n.members.length + ' pages · click to zoom in'));
        }
        b.appendChild(text('div', 'graph-tip-title', n.page));
        if (n.leaf) chipsInto(b, n.tags, null, 8);
        else chipsInto(b, n.tags.slice().sort(function (p, q2) {
          return n.tagCount[q2] - n.tagCount[p];
        }), null, 8);
      });
    }
    function edgeTip(E, px, py) {
      var e = E.e, A = E.p.n, B = E.q.n;
      showTip(px, py, function (b) {
        b.appendChild(text('div', 'graph-tip-crumb', e.n > 1
          ? e.n + ' page links · ' + e.tags.length + ' shared tags'
          : e.tags.length + (e.tags.length === 1 ? ' shared tag' : ' shared tags')));
        b.appendChild(text('div', 'graph-tip-title', G.truncate(A.page, 30) + '  ↔  ' + G.truncate(B.page, 30)));
        chipsInto(b, e.tags, e.n > 1 ? e.tagCount : null, 10);
      });
    }

    // ── Selection and panel ──
    function panelOpen() { return !panel.hidden; }
    function select(key, opts) {
      opts = opts || {};
      selKey = key;
      if (!key || !leafByKey[key]) { focusDepth = 0; }
      computeFocus();
      renderPanel();
      writeState();
      render();
    }
    function flyToLeaf(l) {
      var target = Math.max(s, leafScale(l), sFit);
      target = Math.min(target, sMax);
      var f = freeArea();
      flyTo({ s: target, cx: LX[l.i], cy: LY[l.i], sx: (f.x0 + f.x1) / 2, sy: (f.y0 + f.y1) / 2 }, 700);
    }
    function flyToLeaves(ls, maxS) { flyTo(fitCam(bbox(ls), maxS), 700); }
    function groupLeaves(key) {
      return m.leaves.filter(function (l) { return l.key === key || l.key.indexOf(key + '/') === 0; });
    }

    function renderPanel() {
      panel.innerHTML = '';
      if (!selKey) { panel.hidden = true; return; }
      var leaf = leafByKey[selKey];
      var members = groupLeaves(selKey);
      if (!members.length) { panel.hidden = true; return; }
      panel.hidden = false;

      var head = el('div', 'graph-panel-head');
      var top = (leaf ? leaf.top : selKey.split('/')[0]);
      var crumbRow = el('div', 'graph-panel-crumb');
      var dot = el('span', 'graph-dot');
      dot.style.background = G.sectionColor(m, colors, top);
      crumbRow.appendChild(dot);
      crumbRow.appendChild(text('span', null, leaf
        ? (G.crumb(leaf.href, m.sections) || 'Top level')
        : (selKey.indexOf('/') === -1 ? 'Section' : G.crumb('/' + selKey + '/index.html', m.sections))));
      head.appendChild(crumbRow);
      var close = iconBtn('graph-panel-close', 'close', 'Close details (Esc)');
      close.addEventListener('click', function () { select(null); });
      head.appendChild(close);
      var title = leaf ? el('a', 'graph-panel-title') : el('h3', 'graph-panel-title');
      title.textContent = leaf ? leaf.page : G.label(m, selKey);
      if (leaf) title.href = leaf.href;
      head.appendChild(title);
      panel.appendChild(head);

      var acts = el('div', 'graph-panel-actions');
      if (leaf) {
        var open = el('a', 'graph-btn graph-btn-primary');
        open.href = leaf.href; open.textContent = 'Open page';
        acts.appendChild(open);
        var fb = btn('graph-btn', focusDepth ? 'Focus on' : 'Focus', 'Fade everything but this page\'s neighborhood');
        fb.setAttribute('aria-pressed', focusDepth ? 'true' : 'false');
        if (focusDepth) fb.classList.add('is-on');
        fb.addEventListener('click', function () { setFocus(focusDepth ? 0 : 1); });
        acts.appendChild(fb);
        if (focusDepth) {
          var hops = el('div', 'graph-seg graph-hops');
          [1, 2].forEach(function (d) {
            var hb = btn('graph-seg-btn' + (focusDepth === d ? ' is-on' : ''), d + (d === 1 ? ' hop' : ' hops'));
            hb.setAttribute('aria-pressed', focusDepth === d ? 'true' : 'false');
            hb.addEventListener('click', function () { setFocus(d); });
            hops.appendChild(hb);
          });
          acts.appendChild(hops);
        }
      } else {
        var zb = btn('graph-btn graph-btn-primary', 'Zoom in');
        zb.addEventListener('click', function () { flyToLeaves(members); });
        acts.appendChild(zb);
      }
      panel.appendChild(acts);

      var body = el('div', 'graph-panel-body');
      // Tags: click to add to (or drop from) the filter.
      var tagList = leaf ? leaf.tags.slice() : (function () {
        var cnt = {};
        members.forEach(function (l) { l.tags.forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); });
        return Object.keys(cnt).sort(function (p, q2) { return cnt[q2] - cnt[p] || (p < q2 ? -1 : 1); }).slice(0, 14);
      }());
      if (tagList.length) {
        body.appendChild(text('div', 'graph-panel-h', leaf ? 'Tags' : 'Most used tags'));
        var tg = el('div', 'graph-panel-tags');
        tagList.forEach(function (t) {
          var c = btn('graph-tag' + (S.indexOf(t) !== -1 ? ' is-on' : ''), t, 'Filter the graph by ' + t);
          c.addEventListener('click', function () { toggleTag(t); });
          tg.appendChild(c);
        });
        body.appendChild(tg);
      }

      var rows;
      if (leaf) {
        rows = m.adj[leaf.i].slice().sort(function (p, q2) {
          return q2.w - p.w || (m.leaves[p.j].page < m.leaves[q2.j].page ? -1 : 1);
        }).map(function (x) { return { l: m.leaves[x.j], tags: x.tags }; });
        body.appendChild(text('div', 'graph-panel-h', 'Connected pages · ' + rows.length));
      } else {
        rows = members.slice().sort(function (p, q2) { return p.page < q2.page ? -1 : 1; })
                      .map(function (l) { return { l: l, tags: null }; });
        body.appendChild(text('div', 'graph-panel-h', members.length + ' pages'));
      }
      var list = el('div', 'graph-panel-list');
      rows.forEach(function (r) {
        var row = btn('graph-panel-row');
        var d = el('span', 'graph-dot');
        d.style.background = G.sectionColor(m, colors, r.l.top);
        row.appendChild(d);
        var txt = el('span', 'graph-panel-row-text');
        txt.appendChild(text('span', 'graph-panel-row-title', r.l.page));
        if (r.tags) {
          txt.appendChild(text('span', 'graph-panel-row-sub',
            r.tags.length + ' shared: ' + r.tags.slice(0, 4).join(', ') + (r.tags.length > 4 ? '…' : '')));
        } else {
          var cr = G.crumb(r.l.href, m.sections);
          if (cr) txt.appendChild(text('span', 'graph-panel-row-sub', cr));
        }
        row.appendChild(txt);
        row.addEventListener('click', function () { select(r.l.key); flyToLeaf(r.l); });
        row.addEventListener('dblclick', function () { window.location.href = r.l.href; });
        list.appendChild(row);
      });
      body.appendChild(list);
      panel.appendChild(body);
    }

    function setFocus(d) {
      focusDepth = d;
      computeFocus();
      renderPanel();
      writeState();
      if (focusSet) {
        flyToLeaves(m.leaves.filter(function (l) { return focusSet[l.i]; }), fullScale * 1.5);
      }
      render();
    }

    // ── Tag filter UI ──
    function toggleTag(t) {
      var i = S.indexOf(t);
      if (i === -1) S.push(t); else S.splice(i, 1);
      filterChanged();
    }
    function filterChanged() {
      modeSeg.sync(); colorSeg.sync();
      clearTags.hidden = !S.length;
      modeSeg.classList.toggle('is-idle', S.length < 2);
      renderTagBar();
      renderLegend();
      if (selKey) renderPanel();
      writeState();
      render();
    }
    function renderTagBar() {
      bar.innerHTML = '';
      var f = tagFilter.value.trim().toLowerCase();
      var names = Object.keys(m.byTag).filter(function (t) { return !f || t.indexOf(f) !== -1; });
      names.sort(function (a, b) {
        var ia = S.indexOf(a), ib = S.indexOf(b);
        if (ia !== -1 || ib !== -1) return (ia === -1 ? 1e3 : ia) - (ib === -1 ? 1e3 : ib);
        return m.byTag[b].length - m.byTag[a].length || (a < b ? -1 : 1);
      });
      names.forEach(function (t) {
        var on = S.indexOf(t) !== -1;
        var b = btn('graph-tag' + (on ? ' is-on' : ''));
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on && colorBy === 'tags') {
          var sw = el('span', 'graph-dot');
          sw.style.background = tagHue(t);
          b.appendChild(sw);
        }
        b.appendChild(text('span', null, t));
        b.appendChild(text('span', 'graph-tag-count', String(m.byTag[t].length)));
        b.addEventListener('click', function () { toggleTag(t); });
        bar.appendChild(b);
      });
      if (!names.length) bar.appendChild(text('span', 'graph-tag-none', 'No tag matches “' + f + '”'));
    }

    // Legend: sections (click to fly there), or the selected tags in tag mode.
    function renderLegend() {
      legend.innerHTML = '';
      if (colorBy === 'tags' && S.length) {
        S.forEach(function (t) {
          var row = el('span', 'graph-legend-item');
          var d = el('span', 'graph-dot'); d.style.background = tagHue(t);
          row.appendChild(d); row.appendChild(text('span', null, t));
          legend.appendChild(row);
        });
        return;
      }
      m.tops.forEach(function (t) {
        var row = btn('graph-legend-item', null, 'Fly to ' + G.label(m, t));
        var d = el('span', 'graph-dot'); d.style.background = G.sectionColor(m, colors, t);
        row.appendChild(d);
        row.appendChild(text('span', null, G.label(m, t)));
        row.addEventListener('click', function () { flyToLeaves(groupLeaves(t)); });
        legend.appendChild(row);
      });
    }

    function updateStatus() {
      var groups = cur.nodes.filter(function (n) { return !n.leaf; });
      var hidden = groups.reduce(function (t, n) { return t + n.members.length; }, 0);
      status.textContent = groups.length
        ? (m.leaves.length - hidden) + ' of ' + m.leaves.length + ' pages shown · ' +
          groups.length + (groups.length === 1 ? ' section' : ' sections') + ' folded'
        : 'All ' + m.leaves.length + ' pages shown';
    }
    function updateControls() {
      bIn.disabled = s >= sMax * 0.999;
      bOut.disabled = s <= sMin * 1.001;
      bReset.disabled = !dragged;
    }

    // ── Search ──
    var index = [];
    m.leaves.forEach(function (l) {
      index.push({ key: l.key, title: l.page, crumb: G.crumb(l.href, m.sections), top: l.top, leaf: l });
    });
    GKEYS.forEach(function (k) {
      if (GROUPS[k].leaves.length < 2 || leafByKey[k]) return;
      var l0 = GROUPS[k].leaves[0];
      index.push({ key: k, title: G.label(m, k), crumb: GROUPS[k].leaves.length + ' pages', top: l0.top, leaf: null });
    });
    var hits = [], active = -1;
    function runSearch() {
      var qv = search.value.trim().toLowerCase();
      hits = [];
      if (qv) {
        var toks = qv.split(/\s+/);
        index.forEach(function (it) {
          var t = it.title.toLowerCase(), c = it.crumb.toLowerCase();
          if (!toks.every(function (k) { return t.indexOf(k) !== -1 || c.indexOf(k) !== -1; })) return;
          var sc = t.indexOf(qv) === 0 ? 0 : (new RegExp('\\b' + qv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).test(t) ? 1
                 : t.indexOf(qv) !== -1 ? 2 : 3;
          hits.push({ it: it, sc: sc + (it.leaf ? 0 : 0.5) });
        });
        hits.sort(function (a, b) { return a.sc - b.sc || a.it.title.length - b.it.title.length; });
        hits = hits.slice(0, 8);
      }
      active = hits.length ? 0 : -1;
      drawResults();
    }
    function drawResults() {
      results.innerHTML = '';
      results.hidden = !search.value.trim();
      search.setAttribute('aria-expanded', results.hidden ? 'false' : 'true');
      if (!hits.length) { results.appendChild(text('div', 'graph-result-none', 'No matching page or section')); return; }
      hits.forEach(function (h, i) {
        var r = el('div', 'graph-result' + (i === active ? ' is-active' : ''));
        r.setAttribute('role', 'option');
        r.setAttribute('aria-selected', i === active ? 'true' : 'false');
        var d = el('span', 'graph-dot'); d.style.background = G.sectionColor(m, colors, h.it.top);
        r.appendChild(d);
        var tx2 = el('span', 'graph-result-text');
        tx2.appendChild(text('span', 'graph-result-title', h.it.title));
        if (h.it.crumb) tx2.appendChild(text('span', 'graph-result-sub', h.it.crumb));
        r.appendChild(tx2);
        r.addEventListener('mousedown', function (e) { e.preventDefault(); choose(h.it); });
        results.appendChild(r);
      });
    }
    function choose(it) {
      search.value = '';
      results.hidden = true;
      search.setAttribute('aria-expanded', 'false');
      search.blur();
      select(it.key);
      if (it.leaf) flyToLeaf(it.leaf); else flyToLeaves(groupLeaves(it.key));
    }
    search.addEventListener('input', runSearch);
    search.addEventListener('focus', function () { if (search.value.trim()) runSearch(); });
    search.addEventListener('blur', function () { results.hidden = true; search.setAttribute('aria-expanded', 'false'); });
    search.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!hits.length) return;
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
        drawResults();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (active >= 0 && hits[active]) choose(hits[active].it);
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        search.value = ''; results.hidden = true; search.blur();
      }
    });
    tagFilter.addEventListener('input', renderTagBar);

    // ── Pointer input ──
    var pointers = {}, press = null, pinch = null, lastTap = null;
    function pos(e) {
      var r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function pcount() { return Object.keys(pointers).length; }
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button > 0) return;
      var p = pos(e);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      pointers[e.pointerId] = p;
      fly = null;
      if (pcount() === 1) {
        press = { x: p.x, y: p.y, tx: tx, ty: ty, node: nodeAt(p.x, p.y), moved: false, lx: p.x, ly: p.y };
      } else if (pcount() === 2) {
        var ps = Object.keys(pointers).map(function (k) { return pointers[k]; });
        pinch = { d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1, s: s,
                  mx: (ps[0].x + ps[1].x) / 2, my: (ps[0].y + ps[1].y) / 2, tx: tx, ty: ty };
        press = null;
      }
      tip.hidden = true;
    });
    canvas.addEventListener('pointermove', function (e) {
      var p = pos(e);
      if (pointers[e.pointerId]) pointers[e.pointerId] = p;
      if (pinch && pcount() >= 2) {
        var ps = Object.keys(pointers).map(function (k) { return pointers[k]; });
        var d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1;
        var mx = (ps[0].x + ps[1].x) / 2, my = (ps[0].y + ps[1].y) / 2;
        var ns = clamp(pinch.s * d / pinch.d, sMin, sMax);
        // Keep the world point under the original midpoint under the moving one.
        var wx = (pinch.mx - pinch.tx) / pinch.s, wy = (pinch.my - pinch.ty) / pinch.s;
        s = ns; tx = mx - wx * s; ty = my - wy * s;
        afterCamera();
        return;
      }
      if (press) {
        if (!press.moved && Math.hypot(p.x - press.x, p.y - press.y) > 4) press.moved = true;
        if (!press.moved) return;
        if (press.node && !tw) {
          var dx = (p.x - press.lx) / s, dy = (p.y - press.ly) / s;
          press.node.members.forEach(function (l) { LX[l.i] += dx; LY[l.i] += dy; });
          repositionAll();
          dragged = true;
          updateControls();
          canvas.style.cursor = 'grabbing';
        } else {
          tx = press.tx + (p.x - press.x); ty = press.ty + (p.y - press.y);
          canvas.style.cursor = 'grabbing';
        }
        press.lx = p.x; press.ly = p.y;
        render();
        return;
      }
      if (e.pointerType === 'touch') return;
      var n = nodeAt(p.x, p.y);
      var E = n ? null : edgeAt(p.x, p.y);
      canvas.style.cursor = n ? 'pointer' : (E ? 'help' : 'grab');
      var he = E ? E.e : null;
      if (n !== hover || he !== hoverEdge) { hover = n; hoverEdge = he; render(); }
      if (n) nodeTip(n, p.x, p.y);
      else if (E) edgeTip(E, p.x, p.y);
      else tip.hidden = true;
    });
    function endPointer(e, cancelled) {
      delete pointers[e.pointerId];
      if (pinch) { if (pcount() < 2) pinch = null; press = null; return; }
      if (press && !press.moved && !cancelled) tap(press.node, e);
      press = null;
      canvas.style.cursor = 'grab';
    }
    canvas.addEventListener('pointerup', function (e) { endPointer(e, false); });
    canvas.addEventListener('pointercancel', function (e) { endPointer(e, true); });
    canvas.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'touch' && !press) { hover = null; hoverEdge = null; tip.hidden = true; render(); }
    });

    function tap(n) {
      var t = now();
      if (!n) {
        if (lastTap && !lastTap.key && t - lastTap.t < 350) { lastTap = null; return; }
        lastTap = { key: null, t: t };
        if (selKey) select(null);
        return;
      }
      if (lastTap && lastTap.key === n.key && t - lastTap.t < 380 && n.leaf) {
        window.location.href = n.href;
        return;
      }
      lastTap = { key: n.key, t: t };
      if (n.leaf) {
        select(n.key);
      } else {
        select(n.key);
        flyToLeaves(n.members);
      }
    }

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      fly = null;
      var dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      // A trackpad pinch arrives as ctrl+wheel with small deltas; boost it.
      var f = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018));
      var p = pos(e);
      zoomAt(p.x, p.y, s * f);
    }, { passive: false });

    // ── Buttons and keys ──
    function zoomCenter(f) {
      var c = camCenter();
      flyTo({ s: s * f, cx: c.cx, cy: c.cy }, 320);
    }
    function fitAll() { flyTo(fitCam(bbox(m.leaves)), 600); }
    bIn.addEventListener('click', function () { zoomCenter(1.6); });
    bOut.addEventListener('click', function () { zoomCenter(1 / 1.6); });
    bFit.addEventListener('click', fitAll);
    bReset.addEventListener('click', function () {
      // Ease the dragged pages back home rather than snapping.
      var from = { x: Float64Array.from(LX), y: Float64Array.from(LY) }, t0 = now();
      dragged = false; updateControls();
      (function back() {
        var k = reduce ? 1 : G.ease(clamp((now() - t0) / 500, 0, 1));
        for (var i = 0; i < LX.length; i++) {
          LX[i] = from.x[i] + (lay.x[i] - from.x[i]) * k;
          LY[i] = from.y[i] + (lay.y[i] - from.y[i]) * k;
        }
        repositionAll();
        render();
        if (k < 1) window.requestAnimationFrame(back);
      }());
    });
    var canFull = !!(wrap.requestFullscreen);
    bFull.hidden = !canFull;
    bFull.addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else wrap.requestFullscreen().catch(function () {});
    });

    function onKey(e) {
      var tag = (e.target && e.target.tagName) || '';
      var typing = /INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable);
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (typing) return;
        if (focusDepth) setFocus(0);
        else if (selKey) select(null);
        else if (S.length) { S = []; filterChanged(); }
        return;
      }
      if (typing) return;
      if (e.key === '/') { e.preventDefault(); search.focus(); }
      else if (e.key === '+' || e.key === '=') zoomCenter(1.6);
      else if (e.key === '-' || e.key === '_') zoomCenter(1 / 1.6);
      else if (e.key === '0') fitAll();
    }
    document.addEventListener('keydown', onKey);

    // ── Hash state ──
    // Not until the incoming hash has been applied, or the first filter
    // render would overwrite a deep link before it is read.
    var ready = false;
    function writeState() {
      if (!ready) return;
      var parts = [];
      if (selKey) parts.push('sel=' + encodeURIComponent(selKey));
      if (S.length) parts.push('tags=' + S.map(encodeURIComponent).join(','));
      if (mode === 'all') parts.push('mode=all');
      if (colorBy === 'tags') parts.push('color=tags');
      if (focusDepth) parts.push('focus=' + focusDepth);
      var h = '#graph' + (parts.length ? '?' + parts.join('&') : '');
      if (window.location.hash !== h) {
        try { history.replaceState(null, '', h); } catch (e) { /* file:// etc. */ }
      }
      if (onState) onState(h);
    }

    // ── Sizing ──
    function resize() {
      var rect = stage.getBoundingClientRect();
      var cw = Math.max(300, Math.round(rect.width)), ch = Math.max(300, Math.round(rect.height));
      if (cw === W && ch === H) return;
      var first = !W;
      var c = first ? null : camCenter();
      W = cw; H = ch;
      G.fit(canvas, ctx, W, H);
      sMin = 0; sMax = Infinity;          // so the fit below is not clamped by stale limits
      var f = fitCam(bbox(m.leaves));
      sFit = f.s;
      sMin = sFit * 0.4;
      sMax = Math.max(fullScale * 2.5, sFit * 5);
      if (first) {
        s = sFit;
        tx = W / 2 - f.cx * s; ty = H / 2 - f.cy * s;
        cur = viewFor(openFor(s, null));
        updateStatus();
        intro = reduce ? null : now();
        applyInitial();
      } else {
        tx = W / 2 - c.cx * s; ty = H / 2 - c.cy * s;
      }
      afterCamera();
    }

    function applyInitial() {
      ready = true;
      var key = params.sel;
      if (key && (leafByKey[key] || groupLeaves(key).length)) {
        selKey = key;
        focusDepth = leafByKey[key] ? clamp(parseInt(params.focus, 10) || 0, 0, 2) : 0;
        computeFocus();
        renderPanel();
        setTimeout(function () {
          if (focusSet) flyToLeaves(m.leaves.filter(function (l) { return focusSet[l.i]; }), fullScale * 1.5);
          else if (leafByKey[key]) flyToLeaf(leafByKey[key]);
          else flyToLeaves(groupLeaves(key));
        }, reduce ? 0 : 450);
      }
      writeState();
    }

    var ro = window.ResizeObserver ? new ResizeObserver(function () { resize(); }) : null;
    if (ro) ro.observe(stage);
    window.addEventListener('resize', resize);
    var themeWatch = new MutationObserver(function () {
      colors = G.palette();
      renderLegend(); renderTagBar();
      if (selKey) renderPanel();
      render();
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    filterChanged();
    updateControls();
    window.requestAnimationFrame(resize);

    // Test hook for headless verification: camera, level, and on-screen
    // positions of the current frame's items.
    wrap.__graph = {
      state: function () {
        return { s: s, tx: tx, ty: ty, sig: cur && cur.sig, n: cur && cur.nodes.length, tween: !!tw, fly: !!fly, sel: selKey, S: S.slice(),
                 items: (last ? last.items : []).map(function (o) {
                   return { key: o.n.key, view: o.view, x: X(o.x), y: Y(o.y), a: o.a };
                 }) };
      },
      zoomAt: zoomAt, flyTo: flyTo, select: select, toggleTag: toggleTag, setFocus: setFocus,
      leaf: function (k) { var l = leafByKey[k]; return l ? { x: X(LX[l.i]), y: Y(LY[l.i]) } : null; },
      fullScale: fullScale, openAt: openAt
    };

    return function teardown() {
      if (raf) window.cancelAnimationFrame(raf);
      raf = null; W = 0;
      if (ro) ro.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('keydown', onKey);
      themeWatch.disconnect();
      if (document.fullscreenElement === wrap) document.exitFullscreen();
    };
  }

  G.mount = mount;
}());
