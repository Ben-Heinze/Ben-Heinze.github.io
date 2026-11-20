// "Related pages" — a small neighborhood graph at the foot of every tagged
// page: the page in the middle, every page sharing a tag with it on a ring
// around it (more shared tags = closer), and a faint outer ring of pages two
// steps away. Built on static/graph-core.js, from the same /tag-index.json the
// full graph uses, so a private page can never show up here on the deployed
// site — it is not in the manifest there.
//
// Injected by wiki-inject-tags (publish.el) as
//   <script src="/local-graph.js?v=N" data-page="/ai/…/index.html" defer>
// and builds its own markup, so the published HTML gains nothing that the
// search indexer could harvest.
(function () {
  'use strict';

  var G = window.WikiGraph;
  var me = document.currentScript;
  var href = me && me.getAttribute('data-page');
  if (!G || !href) return;

  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  function text(tag, cls, s) { var e = el(tag, cls); e.textContent = s; return e; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  var MAX1 = 14, MAX2 = 10, LIST = 8;

  function start() {
    G.load().then(function (d) { build(d.pages, d.sections); }).catch(function () {});
  }

  function build(pages, sections) {
    var host = document.getElementById('content');
    if (!host || host.querySelector('.local-graph')) return;
    var m = G.model(pages, sections);
    var ego = null;
    m.leaves.forEach(function (l) { if (l.href === href) ego = l; });
    if (!ego || !m.adj[ego.i].length) return;

    var colors = G.palette();
    var hop1 = m.adj[ego.i].slice().sort(function (a, b) {
      return b.w - a.w || (m.leaves[a.j].page < m.leaves[b.j].page ? -1 : 1);
    });
    var shown1 = hop1.slice(0, MAX1);
    var in1 = {}; hop1.forEach(function (x) { in1[x.j] = x; });

    // Two steps out: pages linked to the shown ring but not to this page,
    // ranked by how strongly they connect to it.
    var score = {}, via = {};
    shown1.forEach(function (x) {
      m.adj[x.j].forEach(function (y) {
        if (y.j === ego.i || in1[y.j]) return;
        score[y.j] = (score[y.j] || 0) + y.w;
        (via[y.j] = via[y.j] || []).push(x.j);
      });
    });
    var hop2 = Object.keys(score).map(Number).sort(function (a, b) {
      return score[b] - score[a] || (m.leaves[a].page < m.leaves[b].page ? -1 : 1);
    }).slice(0, MAX2);

    // ── Markup ──
    var box = el('section', 'local-graph');
    box.setAttribute('aria-label', 'Related pages');
    var head = el('div', 'local-graph-head');
    head.appendChild(text('div', 'local-graph-title', 'Related pages'));
    head.appendChild(text('span', 'local-graph-count',
      hop1.length + (hop1.length === 1 ? ' page shares' : ' pages share') + ' a tag with this one'));
    var full = el('a', 'local-graph-open');
    full.href = '/tags/index.html#graph?sel=' + encodeURIComponent(ego.key) + '&focus=1';
    full.textContent = 'Open in full graph →';
    head.appendChild(full);
    box.appendChild(head);

    var stage = el('div', 'local-graph-stage');
    var canvas = el('canvas', 'local-graph-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Pages sharing tags with this one');
    var tip = el('div', 'graph-tip'); tip.hidden = true;
    stage.appendChild(canvas);
    stage.appendChild(tip);
    box.appendChild(stage);

    // The plain list doubles as the accessible / no-canvas view.
    var list = el('div', 'local-graph-list');
    hop1.forEach(function (x, i) {
      var l = m.leaves[x.j];
      var row = el('a', 'local-graph-row');
      row.href = l.href;
      if (i >= LIST) row.hidden = true;
      var d = el('span', 'graph-dot'); d.style.background = G.sectionColor(m, colors, l.top);
      row.appendChild(d);
      row.appendChild(text('span', 'local-graph-row-title', l.page));
      row.appendChild(text('span', 'local-graph-row-tags', x.tags.join(', ')));
      list.appendChild(row);
    });
    box.appendChild(list);
    if (hop1.length > LIST) {
      var more = el('button', 'local-graph-more');
      more.type = 'button';
      more.textContent = 'Show all ' + hop1.length;
      more.addEventListener('click', function () {
        Array.prototype.forEach.call(list.children, function (r) { r.hidden = false; });
        more.remove();
      });
      box.appendChild(more);
    }
    host.appendChild(box);

    // ── Layout ──
    // Ring order groups neighbors by section, so colors sit together.
    var ring = shown1.slice().sort(function (a, b) {
      var sa = m.slot[m.leaves[a.j].top], sb = m.slot[m.leaves[b.j].top];
      return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb) || b.w - a.w;
    });
    var ang1 = {};
    ring.forEach(function (x, i) { ang1[x.j] = -Math.PI / 2 + i / ring.length * Math.PI * 2; });
    var ang2 = hop2.map(function (j) {
      var sx = 0, sy = 0;
      via[j].forEach(function (k) { if (ang1[k] !== undefined) { sx += Math.cos(ang1[k]); sy += Math.sin(ang1[k]); } });
      return { j: j, a: Math.atan2(sy, sx) + G.jitter(m.leaves[j].key, 'a') * 0.05 };
    });
    // Spread the outer ring so no two sit on top of each other.
    var gap = Math.PI * 2 / Math.max(ang2.length * 1.6, 6);
    for (var it = 0; it < 40; it++) {
      ang2.sort(function (p, q) { return p.a - q.a; });
      for (var i = 0; i < ang2.length; i++) {
        var p = ang2[i], q = ang2[(i + 1) % ang2.length];
        var d = q.a - p.a; if (i === ang2.length - 1) d += Math.PI * 2;
        if (ang2.length > 1 && d < gap) { p.a -= (gap - d) / 2; q.a += (gap - d) / 2; }
      }
    }

    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, nodes = [], hover = null, t0 = null, raf = null;
    var reduce = G.reducedMotion();

    function place() {
      var cx = W / 2, cy = H / 2;
      var rx1 = Math.min(W * 0.3, 250), ry1 = H * 0.3;
      var rx2 = Math.min(W * 0.45, 390), ry2 = H * 0.43;
      nodes = [{ l: ego, x: cx, y: cy, r: 10, kind: 0, tags: ego.tags }];
      ring.forEach(function (x) {
        var f = 1 - 0.2 * Math.min(x.w - 1, 3) / 3;
        nodes.push({ l: m.leaves[x.j], x: cx + Math.cos(ang1[x.j]) * rx1 * f, y: cy + Math.sin(ang1[x.j]) * ry1 * f,
                     r: 4.5 + 1.6 * Math.sqrt(x.w), kind: 1, w: x.w, tags: x.tags });
      });
      ang2.forEach(function (o) {
        nodes.push({ l: m.leaves[o.j], x: cx + Math.cos(o.a) * rx2, y: cy + Math.sin(o.a) * ry2,
                     r: 3.5, kind: 2, via: via[o.j] });
      });
    }
    function find(j) { for (var i = 0; i < nodes.length; i++) if (nodes[i].l.i === j) return nodes[i]; return null; }

    function draw() {
      raf = null;
      var k = (reduce || t0 === null) ? 1 : clamp((now() - t0) / 700, 0, 1);
      var e = G.ease(k);
      ctx.clearRect(0, 0, W, H);
      var c0 = nodes[0];
      function P(n) { return { x: c0.x + (n.x - c0.x) * e, y: c0.y + (n.y - c0.y) * e }; }
      var hk = hover ? hover.l.i : -1;

      // Ring-to-ring links (faint), outer links (dashed), then the spokes.
      ctx.lineCap = 'round';
      for (var a = 1; a < nodes.length; a++) {
        var A = nodes[a];
        if (A.kind === 1) {
          for (var b = a + 1; b < nodes.length; b++) {
            var B = nodes[b];
            if (B.kind !== 1) continue;
            if (!m.adj[A.l.i].some(function (x) { return x.j === B.l.i; })) continue;
            var on = hk === A.l.i || hk === B.l.i;
            var pa = P(A), pb = P(B), c = G.ctrl(pa.x, pa.y, pb.x, pb.y, 0.18);
            ctx.globalAlpha = (on ? 0.5 : 0.1) * e;
            ctx.strokeStyle = colors.muted; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.quadraticCurveTo(c.x, c.y, pb.x, pb.y); ctx.stroke();
          }
        } else if (A.kind === 2) {
          ctx.setLineDash([2, 4]);
          A.via.forEach(function (j) {
            var V = find(j); if (!V) return;
            var on = hk === A.l.i || hk === j;
            var pa = P(A), pv = P(V);
            ctx.globalAlpha = (on ? 0.6 : 0.16) * e;
            ctx.strokeStyle = colors.muted; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pv.x, pv.y); ctx.stroke();
          });
          ctx.setLineDash([]);
        }
      }
      nodes.forEach(function (n) {
        if (n.kind !== 1) return;
        var on = !hover || hover === n || hover === c0;
        var p = P(n), c = G.ctrl(c0.x, c0.y, p.x, p.y, 0.08);
        ctx.globalAlpha = (on ? 0.6 : 0.15) * e;
        ctx.strokeStyle = G.sectionColor(m, colors, n.l.top);
        ctx.lineWidth = Math.min(5, 1 + 0.9 * (n.w - 1));
        ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.quadraticCurveTo(c.x, c.y, p.x, p.y); ctx.stroke();
      });

      // Nodes.
      nodes.slice().reverse().forEach(function (n) {
        var p = n.kind ? P(n) : n, hue = G.sectionColor(m, colors, n.l.top);
        var dim = hover && hover !== n && n.kind !== 0 &&
                  !(hover.kind === 2 && hover.via.indexOf(n.l.i) !== -1) &&
                  !(n.kind === 2 && n.via.indexOf(hover.l.i) !== -1) && hover !== c0;
        ctx.globalAlpha = (n.kind === 2 ? 0.55 : 1) * (dim ? 0.35 : 1) * (n.kind ? e : 1);
        if (n === hover || n.kind === 0) { ctx.shadowColor = G.rgba(hue, 0.7); ctx.shadowBlur = 16; }
        ctx.beginPath(); ctx.arc(p.x, p.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = hue; ctx.fill();
        ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
        ctx.lineWidth = 2; ctx.strokeStyle = colors.stage; ctx.stroke();
        if (n.kind === 0) {
          ctx.beginPath(); ctx.arc(p.x, p.y, n.r + 4.5, 0, Math.PI * 2);
          ctx.lineWidth = 1.8; ctx.strokeStyle = colors.heading; ctx.stroke();
        }
        n.sx = p.x; n.sy = p.y;
      });

      // Labels: this page, then the ring by strength; the outer ring only on hover.
      if (e > 0.7) {
        var placer = new G.Placer(W, H);
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        var order = nodes.filter(function (n) { return n.kind < 2 || n === hover; }).sort(function (p, q) {
          return (q === hover ? 1e6 : 0) - (p === hover ? 1e6 : 0) || p.kind - q.kind || (q.w || 0) - (p.w || 0);
        });
        // The center's box goes in first so nothing is printed over it.
        order.forEach(function (n) {
          var forced = n === hover || n.kind === 0;
          ctx.font = (n.kind === 0 ? '600 12.5px ' : forced ? '600 11.5px ' : '11.5px ') + 'system-ui, -apple-system, sans-serif';
          var s = G.truncate(n.l.page, n.kind === 0 ? 40 : 26);
          var w = ctx.measureText(s).width, top = n.sy + n.r + (n.kind === 0 ? 8 : 4);
          var bx = [n.sx - w / 2 - 2, top - 1, n.sx + w / 2 + 2, top + 15];
          if (!placer.fits(bx) && !(forced && bx[0] >= 0 && bx[2] <= W && bx[3] <= H)) return;
          placer.add(bx);
          ctx.globalAlpha = n.kind === 2 && n !== hover ? 0.7 : 1;
          G.haloText(ctx, s, n.sx, top, forced ? colors.heading : colors.text, colors.stage);
        });
      }
      ctx.globalAlpha = 1;
      if (k < 1 && t0 <= now()) raf = window.requestAnimationFrame(draw);
    }
    function render() { if (!raf && W) raf = window.requestAnimationFrame(draw); }

    function resize() {
      var r = stage.getBoundingClientRect();
      var w = Math.max(260, Math.round(r.width)), h = Math.max(220, Math.round(r.height));
      if (w === W && h === H) return;
      W = w; H = h;
      G.fit(canvas, ctx, W, H);
      place();
      render();
    }

    function nodeAt(x, y) {
      var best = null, bd = Infinity;
      nodes.forEach(function (n) {
        if (n.sx === undefined) return;
        var d = Math.hypot(n.sx - x, n.sy - y);
        if (d <= n.r + 6 && d < bd) { bd = d; best = n; }
      });
      return best;
    }
    function pos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    canvas.addEventListener('pointermove', function (e) {
      var p = pos(e), n = nodeAt(p.x, p.y);
      canvas.style.cursor = n && n.kind ? 'pointer' : 'default';
      if (n !== hover) { hover = n; render(); }
      if (!n) { tip.hidden = true; return; }
      tip.innerHTML = '';
      var cr = G.crumb(n.l.href, m.sections);
      if (cr) tip.appendChild(text('div', 'graph-tip-crumb', cr));
      tip.appendChild(text('div', 'graph-tip-title', n.l.page));
      var line = n.kind === 1 ? (n.tags.length === 1 ? 'Shares ' : 'Shares ' + n.tags.length + ': ') + n.tags.join(', ')
               : n.kind === 2 ? 'Two steps away, via ' + n.via.map(function (j) { return m.leaves[j].page; }).slice(0, 2).join(', ')
               : 'This page';
      tip.appendChild(text('div', 'graph-tip-line', line));
      tip.hidden = false;
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var x = p.x + 14, y = p.y + 14;
      if (x + tw > W - 4) x = p.x - tw - 10;
      if (y + th > H - 4) y = p.y - th - 10;
      tip.style.left = clamp(x, 4, W - tw - 4) + 'px';
      tip.style.top = clamp(y, 4, H - th - 4) + 'px';
    });
    canvas.addEventListener('pointerleave', function () { hover = null; tip.hidden = true; render(); });
    canvas.addEventListener('click', function (e) {
      var p = pos(e), n = nodeAt(p.x, p.y);
      if (n && n.kind) window.location.href = n.l.href;
    });

    // Animate in the first time it scrolls into view.
    if (window.IntersectionObserver && !reduce) {
      var io = new IntersectionObserver(function (es) {
        if (es.some(function (x) { return x.isIntersecting; })) { t0 = now(); io.disconnect(); render(); }
      }, { threshold: 0.3 });
      io.observe(stage);
      t0 = now() + 1e9;   // hold at the center until visible
    }
    if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
    window.addEventListener('resize', resize);
    new MutationObserver(function () {
      colors = G.palette();
      Array.prototype.forEach.call(list.querySelectorAll('.local-graph-row'), function (row, i) {
        row.firstChild.style.background = G.sectionColor(m, colors, m.leaves[hop1[i].j].top);
      });
      render();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    resize();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}());
