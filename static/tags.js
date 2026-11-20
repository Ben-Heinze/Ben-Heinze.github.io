// The /tags/ browse page. Three views behind one hash route:
//   • no hash  — every tag in the wiki with its page count
//   • #graph   — the subject graph: pages as vertices, shared tags as edges.
//                Drawn by static/graph-view.js on top of static/graph-core.js;
//                its state rides along as #graph?sel=…&tags=a,b&mode=all&focus=1
//   • #<tag>   — every page carrying that tag
// The manifest (/tag-index.json) is generated at publish time by
// wiki-build-tag-index in publish.el:
//   pages:    [{ page: "5 Tree Learning", href: "/ai/…/index.html",
//                tags: ["entropy", …] }]
//   sections: { "ai/machine-learning": "Machine Learning", … }  (nav labels,
//             used to title the graph's grouped vertices)
// The tag -> pages inverse and the graph's edges are both derived here rather
// than stored, so the tag vocabulary lives in exactly one place and cannot
// disagree with itself.
//
// Unlike search.js / learn.js / quiz.js this is NOT loaded site-wide: the tag
// chips under a page title are plain <a> links needing no JS, so this script is
// pulled in by content/tags/index.org itself.
(function () {
  'use strict';

  var app = document.getElementById('tags-app');
  if (!app) return;

  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  function text(tag, cls, s) { var e = el(tag, cls); e.textContent = s; return e; }
  function note(s) { return text('p', 'tag-note', s); }

  // Nav labels by content path (the manifest's "sections"), set by render().
  var SECTIONS = {};

  // "/ai/ml/lectures/5-tree-learning/index.html"
  //   -> "AI / Machine Learning / Lecture Notes"
  // Each level is titled from its nav label, since a directory slug can be a
  // short alias ("ml") rather than the name; a level missing from the nav falls
  // back to its raw slug rather than a title-cased guess ("ai" as "Ai").
  function crumb(href) {
    var parts = href.replace(/^\//, '').split('/');
    parts.pop();                                     // index.html / fibonacci.html
    // A page dir holds its own index.html, so drop that too; a standalone
    // snippet page (fibonacci.html) already sits in its parent's dir.
    if (parts.length && /\/index\.html$/.test(href)) parts.pop();
    return parts.map(function (slug, i) {
      return SECTIONS[parts.slice(0, i + 1).join('/')] || slug;
    }).join(' / ');
  }

  // The route: '' (all tags), 'graph', or a tag name. decodeURIComponent is
  // belt-and-braces — wiki-normalize-tag only ever emits [a-z0-9-].
  function route() {
    var h = (window.location.hash || '').replace(/^#/, '');
    if (/^graph(\?|$)/.test(h)) return 'graph';
    try { return decodeURIComponent(h); } catch (e) { return h; }
  }

  // #graph?sel=ai/ml&tags=a,b&mode=all&color=tags&focus=1 -> params object.
  function graphParams() {
    var h = (window.location.hash || '').replace(/^#graph\??/, ''), out = {};
    h.split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('='), k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? '' : kv.slice(i + 1);
      try { v = decodeURIComponent(v); } catch (e) { /* keep raw */ }
      out[k] = v;
    });
    out.tags = out.tags ? out.tags.split(',').filter(Boolean) : [];
    return out;
  }

  // The graph view rewrites its own hash with history.replaceState, which
  // fires no hashchange; this remembers the last hash it wrote so a real
  // navigation (back/forward, a link) is still told apart from it.
  var graphHash = null;

  // Anything the current view left running (the graph's animation frame and
  // window listeners). Torn down before each re-render so switching views does
  // not leak a simulation into the background.
  var teardown = null;

  function render(pages, sections) {
    SECTIONS = sections || {};
    var byTag = {};
    pages.forEach(function (p) {
      (p.tags || []).forEach(function (t) { (byTag[t] = byTag[t] || []).push(p); });
    });

    if (teardown) { teardown(); teardown = null; }
    var r = route();
    app.innerHTML = '';
    app.appendChild(viewSwitcher(r));
    if (r === 'graph') {
      if (window.WikiGraph && window.WikiGraph.mount) {
        graphHash = window.location.hash;
        teardown = window.WikiGraph.mount(app, pages, SECTIONS, graphParams(),
                                          function (h) { graphHash = h; });
      } else {
        app.appendChild(note('Could not load the graph.'));
      }
    }
    else if (r) app.appendChild(tagView(r, byTag));
    else app.appendChild(indexView(byTag, pages.length));
  }

  function viewSwitcher(r) {
    var bar = el('div', 'tag-views');
    [['', 'All tags'], ['graph', 'Graph']].forEach(function (v) {
      var a = el('a', 'tag-view-link');
      a.href = '#' + v[0];
      a.textContent = v[1];
      // A single tag's page list is a drill-down from the list, so it keeps
      // "All tags" marked as the active view rather than neither.
      if ((r === 'graph') === (v[0] === 'graph')) a.className += ' is-active';
      bar.appendChild(a);
    });
    return bar;
  }

  // ── All tags ───────────────────────────────────────────────────────────
  function indexView(byTag, pageCount) {
    var wrap = el('div', 'tag-index');
    var names = Object.keys(byTag);

    if (!names.length) {
      wrap.appendChild(note('No pages are tagged yet. Add some with ' +
                            '`just tag-page <path> <tag>…`.'));
      return wrap;
    }

    // Most-used first, then alphabetical — the counts are what show the wiki's
    // shape, and ties still land somewhere predictable.
    names.sort(function (a, b) {
      return byTag[b].length - byTag[a].length || (a < b ? -1 : a > b ? 1 : 0);
    });

    wrap.appendChild(note(names.length + (names.length === 1 ? ' tag' : ' tags') +
                          ' across ' + pageCount +
                          (pageCount === 1 ? ' tagged page' : ' tagged pages')));

    var list = el('div', 'tag-cloud');
    names.forEach(function (t) {
      var a = el('a', 'tag-cloud-item');
      a.href = '#' + encodeURIComponent(t);
      a.appendChild(text('span', 'tag-cloud-name', t));
      a.appendChild(text('span', 'tag-cloud-count', String(byTag[t].length)));
      list.appendChild(a);
    });
    wrap.appendChild(list);
    return wrap;
  }

  // ── One tag's pages ────────────────────────────────────────────────────
  function tagView(tag, byTag) {
    var wrap = el('div', 'tag-view');

    var pages = byTag[tag];
    if (!pages) {
      wrap.appendChild(text('h2', 'tag-view-title', tag));
      wrap.appendChild(note('No pages carry this tag.'));
      return wrap;
    }

    var h = el('h2', 'tag-view-title');
    h.appendChild(text('span', null, tag));
    h.appendChild(text('span', 'tag-view-count',
                       pages.length + (pages.length === 1 ? ' page' : ' pages')));
    wrap.appendChild(h);

    pages = pages.slice().sort(function (a, b) {
      return a.page < b.page ? -1 : a.page > b.page ? 1 : 0;
    });

    var list = el('div', 'tag-pages');
    pages.forEach(function (p) {
      var row = el('a', 'tag-page');
      row.href = p.href;
      var c = crumb(p.href);
      if (c) row.appendChild(text('div', 'tag-page-crumb', c));
      row.appendChild(text('div', 'tag-page-title', p.page));

      // The page's other tags, so you can keep walking the graph sideways.
      var others = (p.tags || []).filter(function (t) { return t !== tag; });
      if (others.length) {
        var chips = el('div', 'tag-page-tags');
        others.forEach(function (t) { chips.appendChild(text('span', 'page-tag', t)); });
        row.appendChild(chips);
      }
      list.appendChild(row);
    });
    wrap.appendChild(list);
    return wrap;
  }


  // ── Boot ───────────────────────────────────────────────────────────────
  fetch('/tag-index.json')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      var pages = (data && Array.isArray(data.pages)) ? data.pages : [];
      // sections maps a content path to its nav label, for the graph's
      // hierarchy; absent on an older build, in which case group vertices fall
      // back to a de-slugified path segment.
      var sections = (data && data.sections) || {};
      render(pages, sections);
      window.addEventListener('hashchange', function () {
        if (window.location.hash === graphHash) return;
        render(pages, sections);
      });
    })
    .catch(function () {
      app.innerHTML = '';
      app.appendChild(note('Could not load the tag index.'));
    });
}());
