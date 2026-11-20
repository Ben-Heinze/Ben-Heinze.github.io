// Shared core for the subject graph (/tags/#graph, static/graph-view.js) and
// the per-page "Related pages" mini graph (static/local-graph.js).
//
// Exposes window.WikiGraph: the model (pages -> leaves, tag edges, hierarchy
// levels), one deterministic world layout, the theme palette with a hue per
// top-level section, and the canvas drawing primitives both views share.
//
// Why the layout is computed once, up front, and never re-simulated live:
// the previous graph re-ran its physics on every level change with a new ideal
// edge length, so the whole picture exploded and re-settled each time you
// zoomed. Here the page-level layout is solved synchronously at load, and every
// coarser level is *derived* from it — a group sits at the centroid of the pages
// it holds. A level change is therefore a pure tween between two known
// arrangements: children slide out of the spot their group occupied, and back.
(function () {
  'use strict';

  // ── Paths ──────────────────────────────────────────────────────────────
  // "/ai/ml/lectures/5-tree-learning/index.html" -> "ai/ml/lectures/5-tree-learning"
  // "/algorithms/fibonacci.html" -> "algorithms/fibonacci"
  function pathKey(href) {
    return (href || '').replace(/^\//, '')
                       .replace(/\/index\.html$/, '')
                       .replace(/\.html$/, '');
  }

  // "/ai/ml/lectures/5-tree-learning/index.html"
  //   -> "AI / Machine Learning / Lecture Notes"
  // Each level is titled from its nav label (a slug can be a short alias like
  // "ml"); a level missing from the nav falls back to its raw slug.
  function crumb(href, sections) {
    sections = sections || {};
    var parts = href.replace(/^\//, '').split('/');
    parts.pop();
    if (parts.length && /\/index\.html$/.test(href)) parts.pop();
    return parts.map(function (slug, i) {
      return sections[parts.slice(0, i + 1).join('/')] || slug;
    }).join(' / ');
  }

  // Deterministic pseudo-random in [-1,1] from a key (FNV-1a), so the layout
  // is identical on every visit and the map stays memorable.
  function jitter(key, salt) {
    var s = key + '#' + salt, h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return (h % 2000) / 1000 - 1;
  }

  function prettify(slug) {
    return slug.replace(/-/g, ' ').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
  }

  function byName(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  // Tags two pages have in common, in the first page's order.
  function shared(a, b) {
    return (a || []).filter(function (t) { return (b || []).indexOf(t) !== -1; });
  }

  // ── Model ──────────────────────────────────────────────────────────────
  // One leaf per page, the page-to-page edges (with the tags behind each),
  // the top-level sections in their fixed color order, and the depth.
  function model(pages, sections) {
    sections = sections || {};
    var byTag = {};
    pages.forEach(function (p) {
      (p.tags || []).forEach(function (t) { (byTag[t] = byTag[t] || []).push(p); });
    });

    var leaves = pages.map(function (p, i) {
      var key = pathKey(p.href);
      var seg = key ? key.split('/') : [];
      return { i: i, key: key, seg: seg, top: seg[0] || key,
               page: p.page, href: p.href, tags: (p.tags || []).slice(), deg: 0 };
    });
    var maxDepth = leaves.reduce(function (m, l) { return Math.max(m, l.seg.length); }, 1);

    var index = {};
    leaves.forEach(function (l) { index[l.href] = l.i; });

    // Edge per pair of pages sharing at least one tag; w = number shared.
    var seen = {}, base = [];
    Object.keys(byTag).sort(byName).forEach(function (t) {
      var ps = byTag[t];
      for (var a = 0; a < ps.length; a++) {
        for (var b = a + 1; b < ps.length; b++) {
          var i = index[ps[a].href], j = index[ps[b].href];
          if (i === undefined || j === undefined || i === j) continue;
          var lo = Math.min(i, j), hi = Math.max(i, j), k = lo + '|' + hi;
          if (seen[k] === undefined) {
            seen[k] = base.length;
            base.push({ a: lo, b: hi, w: 0, tags: [] });
          }
          var e = base[seen[k]];
          e.w++; e.tags.push(t);
        }
      }
    });
    base.forEach(function (e) {
      leaves[e.a].deg++; leaves[e.b].deg++;
      // Specificity: a tag on two pages says far more about them than one on
      // thirty. Each shared tag contributes 2/(pages carrying it), so a link
      // made only of a broad tag like "machine-learning" draws faint and a
      // rare shared tag draws bold — the hairball of a big clique recedes.
      e.spec = e.tags.reduce(function (t, tag) { return t + 2 / byTag[tag].length; }, 0);
    });

    // Adjacency at page level, for focus mode and the details panel.
    var adj = leaves.map(function () { return []; });
    base.forEach(function (e) {
      adj[e.a].push({ j: e.b, w: e.w, tags: e.tags });
      adj[e.b].push({ j: e.a, w: e.w, tags: e.tags });
    });

    // Color slots: top-level sections, biggest first, ties by name. Color
    // follows the section, so it is stable as long as the wiki's shape is.
    var topCount = {};
    leaves.forEach(function (l) { topCount[l.top] = (topCount[l.top] || 0) + 1; });
    var tops = Object.keys(topCount).sort(function (a, b) {
      return topCount[b] - topCount[a] || byName(a, b);
    });
    var slot = {};
    tops.forEach(function (t, i) { slot[t] = i < 8 ? i : -1; });

    return { leaves: leaves, base: base, adj: adj, byTag: byTag, maxDepth: maxDepth,
             sections: sections, tops: tops, slot: slot, topCount: topCount };
  }

  function label(m, key) {
    return m.sections[key] || prettify(key.split('/').pop() || key);
  }

  // Collapse the model to a "cut" through the section tree: KEYOF maps each
  // page to the vertex standing for it — itself, or one of its ancestor
  // sections. Positions are not stored here — see positions().
  function levelView(m, level) {
    return cutView(m, function (l) { return l.seg.slice(0, level).join('/') || l.key; });
  }

  // The cut where exactly the sections in OPEN are split: a page climbs down
  // its path while each section on it is open.
  function openView(m, open) {
    return cutView(m, function (l) {
      var d = 1;
      while (d < l.seg.length && open[l.seg.slice(0, d).join('/')]) d++;
      return l.seg.slice(0, d).join('/') || l.key;
    });
  }

  function cutView(m, keyOf) {
    var groups = {}, nodes = [], of = [];
    m.leaves.forEach(function (l) {
      var key = keyOf(l);
      var g = groups[key];
      if (!g) {
        g = groups[key] = { key: key, top: l.top, members: [], tags: [], tagCount: {}, deg: 0 };
        g.i = nodes.length;
        nodes.push(g);
      }
      of[l.i] = g.i;
      g.members.push(l);
      l.tags.forEach(function (t) {
        if (!g.tagCount[t]) g.tags.push(t);
        g.tagCount[t] = (g.tagCount[t] || 0) + 1;
      });
    });

    nodes.forEach(function (g) {
      // A group of exactly one page at that page's own depth *is* that page.
      g.leaf = g.members.length === 1 && g.members[0].key === g.key;
      g.page = g.leaf ? g.members[0].page : label(m, g.key);
      g.href = g.leaf ? g.members[0].href : null;
      g.tags.sort();
    });

    // One edge per pair of groups, carrying the summed weight and a count per
    // shared tag of the page edges it stands for.
    var seen = {}, edges = [];
    m.base.forEach(function (e) {
      var a = of[e.a], b = of[e.b];
      if (a === b) return;
      var i = Math.min(a, b), j = Math.max(a, b), k = i + '|' + j;
      if (seen[k] === undefined) {
        seen[k] = edges.length;
        edges.push({ a: i, b: j, w: 0, n: 0, spec: 0, tagCount: {} });
      }
      var x = edges[seen[k]];
      x.w += e.w; x.n++; x.spec += e.spec;
      e.tags.forEach(function (t) { x.tagCount[t] = (x.tagCount[t] || 0) + 1; });
    });
    edges.forEach(function (e) {
      nodes[e.a].deg++; nodes[e.b].deg++;
      e.tags = Object.keys(e.tagCount).sort(function (p, q) {
        return e.tagCount[q] - e.tagCount[p] || byName(p, q);
      });
    });
    var byKey = {};
    nodes.forEach(function (n) { byKey[n.key] = n; });
    return { nodes: nodes, edges: edges, of: of, byKey: byKey };
  }

  // Group positions = centroid of member leaf positions (LX/LY arrays).
  function positions(view, LX, LY) {
    view.nodes.forEach(function (n) {
      var x = 0, y = 0;
      n.members.forEach(function (l) { x += LX[l.i]; y += LY[l.i]; });
      n.x = x / n.members.length;
      n.y = y / n.members.length;
    });
  }

  // ── Layout ─────────────────────────────────────────────────────────────
  // A d3-style velocity simulation, run to completion synchronously:
  //   • many-body repulsion (k²/d)
  //   • weighted link springs toward a rest length of ~k
  //   • a cluster force pulling each page toward the live centroid of each
  //     of its ancestor sections (strongest for the top-level section), so the
  //     hierarchy is spatially coherent and a group's centroid is a sensible
  //     place for it to stand
  //   • a weak pull to the origin and collision by radius
  // Velocity decay (friction) plus alpha decay means it converges smoothly
  // rather than jittering. World units: k = 60 is the nominal page spacing.
  var K = 60;

  function leafRadius(l) { return 5 + 1.6 * Math.sqrt(l.deg); }

  function layout(m, opt) {
    opt = opt || {};
    var L = m.leaves, n = L.length;
    var X = new Float64Array(n), Y = new Float64Array(n);
    var VX = new Float64Array(n), VY = new Float64Array(n);
    if (!n) return { x: X, y: Y };

    // Seed: section anchors around a circle (angle share by size), each
    // section's pages on a golden-angle spiral around its anchor.
    var GA = Math.PI * (3 - Math.sqrt(5));
    var R = K * Math.sqrt(n) * 0.55;
    var angle = 0, anchor = {};
    m.tops.forEach(function (t) {
      var share = m.topCount[t] / n * Math.PI * 2;
      anchor[t] = { a: angle + share / 2, c: 0 };
      angle += share;
    });
    L.forEach(function (l) {
      var an = anchor[l.top], k = an.c++;
      var cx = Math.cos(an.a) * R, cy = Math.sin(an.a) * R;
      var r = K * 0.55 * Math.sqrt(k + 0.5);
      X[l.i] = cx + r * Math.cos(k * GA) + jitter(l.key, 'x') * 4;
      Y[l.i] = cy + r * Math.sin(k * GA) + jitter(l.key, 'y') * 4;
    });

    // Groups at each depth (2+ members only), for the cluster force.
    var clusters = [];
    for (var d = 1; d < m.maxDepth; d++) {
      var g = {};
      L.forEach(function (l) {
        if (l.seg.length <= d) {
          // A section's own index page belongs with the section it heads.
          if (l.seg.length !== d) return;
        }
        var key = l.seg.slice(0, d).join('/');
        (g[key] = g[key] || []).push(l.i);
      });
      Object.keys(g).forEach(function (key) {
        if (g[key].length > 1) clusters.push({ m: g[key], s: (d === 1 ? 0.22 : 0.12 / Math.sqrt(d - 1)) * (opt.c || 1) });
      });
    }

    var rad = L.map(leafRadius);
    var alpha = 1, decay = 1 - Math.pow(0.001, 1 / 320);
    // d3's many-body default is -30 for ~30px links; scaled to K.
    var Q = opt.q || K * 2.2;
    // Gravity: strong enough that the sections pack around the middle instead
    // of drifting into a ring with nothing at its center (cross-section links
    // are few, so little else pulls them together).
    var gravity = opt.g || 0.15;

    for (var it = 0; it < 320; it++) {
      var i, j, dx, dy, d2, f;

      // Repulsion.
      for (i = 0; i < n; i++) {
        for (j = i + 1; j < n; j++) {
          dx = X[i] - X[j]; dy = Y[i] - Y[j];
          d2 = dx * dx + dy * dy;
          if (d2 < 1) { dx = jitter(L[i].key, j) ; dy = jitter(L[j].key, i); d2 = dx * dx + dy * dy + 0.01; }
          if (d2 < K * K / 16) d2 = K * K / 16;
          f = Q * alpha / d2;
          VX[i] += dx * f; VY[i] += dy * f;
          VX[j] -= dx * f; VY[j] -= dy * f;
        }
      }

      // Links.
      m.base.forEach(function (e) {
        var a = e.a, b = e.b;
        var ex = X[b] + VX[b] - X[a] - VX[a], ey = Y[b] + VY[b] - Y[a] - VY[a];
        var l = Math.sqrt(ex * ex + ey * ey) || 0.01;
        var rest = K * (1.15 - 0.12 * Math.min(e.w - 1, 3));
        var s = Math.min(1, (0.6 + 0.25 * (e.w - 1))) / Math.min(L[a].deg, L[b].deg);
        var k2 = (l - rest) / l * alpha * s * 0.5;
        ex *= k2; ey *= k2;
        VX[a] += ex; VY[a] += ey;
        VX[b] -= ex; VY[b] -= ey;
      });

      // Cluster cohesion.
      clusters.forEach(function (c) {
        var cx = 0, cy = 0;
        c.m.forEach(function (q) { cx += X[q]; cy += Y[q]; });
        cx /= c.m.length; cy /= c.m.length;
        c.m.forEach(function (q) {
          VX[q] += (cx - X[q]) * alpha * c.s;
          VY[q] += (cy - Y[q]) * alpha * c.s;
        });
      });

      // Integrate with friction, plus a weak centering pull.
      for (i = 0; i < n; i++) {
        VX[i] -= X[i] * alpha * gravity;
        VY[i] -= Y[i] * alpha * gravity;
        VX[i] *= 0.6; VY[i] *= 0.6;
        X[i] += VX[i]; Y[i] += VY[i];
      }

      // Collision: push overlapping discs apart (with label breathing room).
      for (i = 0; i < n; i++) {
        for (j = i + 1; j < n; j++) {
          var min = rad[i] + rad[j] + 14;
          dx = X[j] - X[i]; dy = Y[j] - Y[i];
          d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          var dd = Math.sqrt(d2) || 0.01;
          var push = (min - dd) / dd * 0.5 * 0.7;
          X[i] -= dx * push; Y[i] -= dy * push;
          X[j] += dx * push; Y[j] += dy * push;
        }
      }

      alpha -= alpha * decay;
    }

    // Center on the origin.
    var mx = 0, my = 0;
    for (var q = 0; q < n; q++) { mx += X[q]; my += Y[q]; }
    mx /= n; my /= n;
    for (q = 0; q < n; q++) { X[q] -= mx; Y[q] -= my; }
    return { x: X, y: Y };
  }

  // Median nearest-neighbor distance of a set of points — how much screen
  // a level needs per vertex. Drives the level-of-detail choice.
  function spacing(nodes) {
    if (nodes.length < 2) return Infinity;
    var ds = nodes.map(function (a) {
      var best = Infinity;
      nodes.forEach(function (b) {
        if (a === b) return;
        var dx = a.x - b.x, dy = a.y - b.y, d = dx * dx + dy * dy;
        if (d < best) best = d;
      });
      return Math.sqrt(best);
    }).sort(function (p, q) { return p - q; });
    return ds[Math.floor(ds.length / 2)];
  }

  // ── Palette ────────────────────────────────────────────────────────────
  // Section hues come from --graph-c1…--graph-c8 in style.css (light and
  // dark selected separately there); everything else from the site theme.
  function palette() {
    var cs = getComputedStyle(document.documentElement);
    var get = function (v, d) { return (cs.getPropertyValue(v) || d).trim() || d; };
    var hues = [];
    for (var i = 1; i <= 8; i++) hues.push(get('--graph-c' + i, '#888888'));
    return {
      text: get('--text', '#1a1a1a'),
      heading: get('--heading', '#000'),
      muted: get('--muted', '#555'),
      accent: get('--accent', '#0645ad'),
      border: get('--border-strong', '#ccc'),
      grid: get('--border', '#ddd'),
      panel: get('--panel-bg', '#fff'),
      stage: get('--graph-stage', get('--toc-bg', '#f8f8f8')),
      other: get('--graph-other', '#8a8a8a'),
      hues: hues,
      dark: document.documentElement.getAttribute('data-theme') === 'dark'
    };
  }

  function sectionColor(m, colors, top) {
    var s = m.slot[top];
    return (s === undefined || s < 0) ? colors.other : colors.hues[s];
  }

  // "#rrggbb" (or "#rgb") + alpha -> "rgba(...)"; anything else passes through.
  function rgba(hex, a) {
    var h = (hex || '').trim();
    if (h[0] !== '#') return h;
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    var n = parseInt(h.slice(1, 7), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // ── Canvas helpers ─────────────────────────────────────────────────────
  // Size a canvas to its CSS box at device pixel ratio; returns [w, h].
  function fit(canvas, ctx, w, h) {
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // The control point of an edge's gentle curve: the midpoint pushed
  // sideways by a fraction of the length, always bending the same way
  // relative to the lower-indexed end so the curves read as one family.
  function ctrl(ax, ay, bx, by, bend) {
    var mx = (ax + bx) / 2, my = (ay + by) / 2;
    var dx = bx - ax, dy = by - ay;
    return { x: mx - dy * bend, y: my + dx * bend };
  }

  // Distance from (px,py) to a quadratic curve, by sampling.
  function curveDist(px, py, ax, ay, cx, cy, bx, by) {
    var best = Infinity, lx = ax, ly = ay;
    for (var s = 1; s <= 12; s++) {
      var t = s / 12, u = 1 - t;
      var x = u * u * ax + 2 * u * t * cx + t * t * bx;
      var y = u * u * ay + 2 * u * t * cy + t * t * by;
      var d = segDist(px, py, lx, ly, x, y);
      if (d < best) best = d;
      lx = x; ly = y;
    }
    return best;
  }
  function segDist(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    var t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    var x = ax + t * dx - px, y = ay + t * dy - py;
    return Math.sqrt(x * x + y * y);
  }

  // Convex hull (Andrew's monotone chain) of [{x,y}].
  function hull(pts) {
    if (pts.length < 3) return pts.slice();
    pts = pts.slice().sort(function (a, b) { return a.x - b.x || a.y - b.y; });
    var cross = function (o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); };
    var lo = [], up = [], i;
    for (i = 0; i < pts.length; i++) {
      while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop();
      lo.push(pts[i]);
    }
    for (i = pts.length - 1; i >= 0; i--) {
      while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop();
      up.push(pts[i]);
    }
    up.pop(); lo.pop();
    return lo.concat(up);
  }

  // A smooth closed blob through a hull: quadratic curves between edge
  // midpoints, with the hull vertices as control points.
  function blobPath(ctx, h) {
    ctx.beginPath();
    if (h.length === 1) { ctx.arc(h[0].x, h[0].y, 1, 0, Math.PI * 2); return; }
    var mid = function (a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    var start = mid(h[h.length - 1], h[0]);
    ctx.moveTo(start.x, start.y);
    for (var i = 0; i < h.length; i++) {
      var p = h[i], q = mid(p, h[(i + 1) % h.length]);
      ctx.quadraticCurveTo(p.x, p.y, q.x, q.y);
    }
    ctx.closePath();
  }

  // Greedy label placer: boxes are [x0,y0,x1,y1]; refuses overlaps and
  // anything not wholly inside W×H.
  function Placer(W, H) { this.W = W; this.H = H; this.boxes = []; }
  Placer.prototype.fits = function (b) {
    if (b[0] < 0 || b[1] < 0 || b[2] > this.W || b[3] > this.H) return false;
    for (var i = 0; i < this.boxes.length; i++) {
      var q = this.boxes[i];
      if (b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]) return false;
    }
    return true;
  };
  Placer.prototype.add = function (b) { this.boxes.push(b); };

  // Draw TEXT centered at x with its top at y, haloed in the stage color so it
  // stays legible where it crosses an edge.
  function haloText(ctx, s, x, y, fill, halo) {
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = halo;
    ctx.strokeText(s, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(s, x, y);
  }

  function truncate(s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOutBack(t) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // Shared manifest fetch, so a page carrying both views fetches once.
  var manifest = null;
  function load() {
    if (!manifest) {
      manifest = fetch('/tag-index.json').then(function (r) {
        if (!r.ok) throw new Error('tag-index.json: ' + r.status);
        return r.json();
      }).then(function (data) {
        return {
          pages: (data && Array.isArray(data.pages)) ? data.pages : [],
          sections: (data && data.sections) || {}
        };
      });
    }
    return manifest;
  }

  window.WikiGraph = {
    pathKey: pathKey, crumb: crumb, jitter: jitter, prettify: prettify, shared: shared,
    model: model, label: label, levelView: levelView, openView: openView, cutView: cutView, positions: positions,
    layout: layout, spacing: spacing, leafRadius: leafRadius, K: K,
    palette: palette, sectionColor: sectionColor, rgba: rgba,
    fit: fit, ctrl: ctrl, curveDist: curveDist, hull: hull, blobPath: blobPath,
    Placer: Placer, haloText: haloText, truncate: truncate,
    ease: ease, easeOutBack: easeOutBack, reducedMotion: reducedMotion, load: load
  };
}());
