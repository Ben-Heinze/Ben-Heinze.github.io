# yappopotamus

Personal wiki built with [Org mode](https://orgmode.org/), published to a static HTML website via Emacs `org-publish`. Content lives as plain-text `.org` files organized by subject. A single build command turns them into a browsable site with syntax-highlighted, executable code blocks.

---

## Table of Contents

1. [How It Works](#how-it-works)
2. [Prerequisites](#prerequisites)
3. [Getting Started](#getting-started)
4. [Directory Structure](#directory-structure)
5. [Why Emacs?](#why-emacs)
6. [Org Mode Basics](#org-mode-basics)
7. [Org Babel: Runnable Code Blocks](#org-babel-runnable-code-blocks)
8. [#+INCLUDE: Single Source of Truth](#include-single-source-of-truth)
9. [Emacs Interactive Commands](#emacs-interactive-commands)
10. [How to Add a New Snippet](#how-to-add-a-new-snippet)
11. [Adding & Managing Pages](#adding--managing-pages)
12. [Tagging Pages](#tagging-pages)
13. [Turning a Lecture PDF into Notes](#turning-a-lecture-pdf-into-notes)
14. [Citations & Bibliography](#citations--bibliography)
15. [Building the Site](#building-the-site)
16. [Initial Project Setup Notes](#initial-project-setup-notes)

---

## How It Works

The pipeline has three layers:

```
content/**/*.org  →  Emacs (org-publish)  →  public/ (HTML + CSS)
```

**Layer 1 — Content (`.org` files)**
You write plain-text Org mode files in `content/`. Each subject has its own folder. Small, self-contained snippet files (one concept each) live inside each folder and get stitched into that folder's `index.org` via `#+INCLUDE`.

**Layer 2 — Build (`publish.el` + `org-publish`)**
Running `emacs --batch -l publish.el -f org-publish-all` does the following for every `.org` file:
1. Resolves all `#+INCLUDE` directives, assembling the full document.
2. Executes every Org Babel code block (Python, R, shell, etc.), captures the output, and inserts it into the document as a `#+RESULTS:` block.
3. Converts the assembled document to HTML, injecting the sidebar navigation (generated from `nav.json`) and stylesheet.
4. Writes the result to `public/` mirroring the `content/` directory structure.

The sidebar and the homepage's section index are both generated from a single source of truth, `nav.json`, so every page shares one consistent, hierarchical navigation tree.

Static files (images, PDFs, the stylesheet) are copied to `public/` as-is.

**Layer 3 — Output (`public/`)**
A self-contained static website. No server, no database. Serve it locally with Python's built-in HTTP server, or deploy the folder to any web host.

**What Nix does**
Nix pins exact versions of Emacs, Python, and R into your shell via `flake.nix`. When Babel executes a code block, it calls the binaries Nix provides. Anyone who clones this repo and enters the Nix shell gets an identical environment.

---

## Prerequisites

- **Nix** with flakes enabled (`experimental-features = nix-command flakes` in `~/.config/nix/nix.conf`)
- **direnv** installed and hooked into your shell

No manual Emacs installation, no pip, no R setup — Nix handles all of it.

---

## Getting Started

**1. Allow direnv (first time only)**

```bash
direnv allow
```

This triggers Nix to build the dev shell defined in `flake.nix`, which provides `emacs`, `python3`, and `R`. Subsequent `cd`s into the project load the shell instantly from cache.

**2. Build and serve — the easy way**

```bash
just run
```

This one recipe does everything: it rebuilds the site, starts the dev server (`serve.py`) on `http://localhost:8080`, and opens it in your browser. The dev server watches `content/`, `static/`, and `nav.json`, rebuilds on every save, and live-reloads any open page — so you can edit `.org` files and see the result without touching the terminal again.

> The live-reload client is injected only when a page is served by `serve.py`; it is never baked into `public/`, so the built output stays clean and deployable anywhere.

**Or, the manual way**

Build once, then serve the static output yourself:

```bash
emacs --batch -l publish.el -f org-publish-all      # output lands in public/
python3 -m http.server 8080 --directory public/     # serve it (no live reload)
```

Open `http://localhost:8080` in a browser.

> **Why not just open `public/index.html` directly?**
> The stylesheet is referenced as `/style.css` (a root-relative path). Browsers resolve root-relative paths against a server root, not the filesystem. A local HTTP server provides that root. Opening the file directly will load the page without any styling.

---

## Directory Structure

```
yappopotamus/
│
├── flake.nix                  Nix dev shell — pins Emacs, Python, R
├── .envrc                     Tells direnv to use the Nix flake
├── publish.el                 Emacs Lisp config that drives org-publish
├── nav.json                   Navigation tree — single source of truth for the
│                              sidebar and the homepage section index
├── serve.py                   Dev server: live-reload + the page-management CLI
├── pdftext.py                 PDF → text dump, for turning lecture PDFs into notes
├── justfile                   Task recipes (run, new-page, delete/move/rename)
├── main.bib                   Shared bibliography (see Citations below)
│
├── unparsed_pdfs/             Drop a lecture PDF here to work through it
├── parsed_pdfs/               Its text dump (just parse-pdf) and the notes built from it
│
├── content/                   All .org source files
│   ├── index.org              Home page (section index is auto-generated)
│   ├── search/index.org       Mount point for the search UI
│   ├── tags/index.org         Mount point for the tag browser
│   ├── algorithms/
│   │   ├── index.org          Algorithms section — includes snippets below
│   │   ├── fibonacci.org      Snippet: recursive Fibonacci in Python
│   │   └── spanning-trees/
│   │       └── index.org      A nested sub-page (sections can nest to any depth)
│   ├── ai/
│   │   └── index.org          AI section
│   ├── statistics/
│   │   ├── index.org          Statistics section
│   │   └── linear-regression/
│   │       └── index.org      Nested sub-page
│   └── examples/
│       ├── index.org          Examples section
│       ├── python-block.org   Python code block reference
│       ├── r-block.org        R code block reference
│       ├── tables.org         Manual and generated tables
│       ├── links-and-files.org  PDF, image, and page links
│       ├── text-formatting.org  Inline markup, lists, block quotes
│       └── named-blocks.org   #+NAME and #+CALL reuse patterns
│
├── static/                    Client-side assets, copied verbatim to public/
│   ├── style.css              Global stylesheet
│   ├── new-page.js            Sidebar behavior — active link, collapse, theme toggle
│   ├── search.js              Site search: the Ctrl/Cmd-K overlay and /search/
│   ├── learn.js               Per-page Learn mode (flashcards, cloze, MC)
│   ├── quiz.js                Gradeable quiz widgets
│   ├── tags.js                The /tags/ browser (tag list, per-tag pages)
│   ├── graph-core.js          Subject graph: model, layout, palette, drawing
│   ├── graph-view.js          The full interactive graph at /tags/#graph
│   └── local-graph.js         "Related pages" mini graph on each tagged page
│
└── public/                    Generated output — do not edit by hand
    ├── index.html
    ├── style.css
    ├── new-page.js
    ├── algorithms/
    │   ├── index.html
    │   └── fibonacci.html
    └── ...
```

A **page** is a directory containing an `index.org`; nesting directories nests pages, so the navigation tree can go as deep as you like. Standalone snippet files (like `fibonacci.org`) live alongside a page's `index.org` and are pulled in with `#+INCLUDE`.

`public/` is gitignored. It is always regenerable from the source files.

---

## Why Emacs?

Org mode is not ust a file format — it is an Emacs subsystem. The `org-publish` function that converts `.org` files to HTML lives inside Emacs and can only be called from within an Emacs process. The `--batch` flag runs Emacs headlessly (no window, no UI), so the build command works in any terminal without opening an editor.

You do not need to use Emacs as your day-to-day editor. You can write `.org` files in any text editor. However, Emacs gives you significant advantages when working with Org files interactively:

- Execute code blocks and see results inline without rebuilding the whole site.
- Toggle image display inside the editor.
- Fold and unfold sections to navigate large documents.
- Edit source blocks in a dedicated buffer with full language support.

These are conveniences, not requirements. The build pipeline works regardless of which editor you write the files in.

---

## Org Mode Basics

An `.org` file is plain text with a small set of markup conventions.

**Headings** — defined by leading `*` characters. Depth is determined by the number of `*`s.

```org
* Top-level heading
** Second-level heading
*** Third-level heading
```

**Document metadata** — keyword lines at the top of the file.

```org
#+TITLE: My Page Title
#+AUTHOR: Ben Heinze
#+OPTIONS: toc:2 num:nil
```

`toc:2` generates a table of contents down to 2 heading levels deep. `num:nil` disables section numbering.

**Formatting**

```org
*bold*   /italic/   =code=   ~verbatim~   +strikethrough+
```

**Links**

```org
[[https://example.com][Link text]]        External URL
[[file:other-page.org][Other page]]       Link to another .org file
[[file:images/photo.png]]                 Inline image (no link text = renders as image)
[[file:pdfs/paper.pdf][Read the paper]]   Link to a PDF
```

**Block quotes**

```org
#+begin_quote
This text will appear as a block quote.
#+end_quote
```

**Example blocks** (displayed verbatim, not executed)

```org
#+begin_example
this is shown as-is, no syntax highlighting
#+end_example
```

> **Gotcha — `#+` keywords inside example blocks:** Org's preprocessor runs before it fully parses block boundaries, so a line like `#+INCLUDE:` inside a `#+begin_example` will still be executed rather than shown literally. To display a `#+` keyword as plain text inside an example block, prefix it with a comma:
> ```org
> #+begin_example
> ,#+INCLUDE: "fibonacci.org" :minlevel 2
> #+end_example
> ```
> The comma is stripped from the output — readers see `#+INCLUDE:` — but the preprocessor skips it. The same rule applies to `#+begin_src`, `#+RESULTS:`, and any other `#+` keyword you want to show as an example rather than execute.

**Tables** — Org auto-aligns them when you press `TAB` inside the table in Emacs.

```org
| Name     | Value |
|----------+-------|
| Alpha    |    42 |
| Beta     |    99 |
```

**Including another file**

```org
#+INCLUDE: "snippet.org" :minlevel 2
```

See the [#+INCLUDE section](#include-single-source-of-truth) below for full details.

---

## Org Babel: Runnable Code Blocks

Org Babel is the subsystem that handles executable code inside Org files.

**Basic syntax**

```org
#+begin_src python :results output
print("hello from Python")
#+end_src
```

The `:results output` header argument tells Babel to capture what the block prints to stdout. Other common header arguments:

| Argument | Effect |
|---|---|
| `:results output` | Capture printed output (stdout) |
| `:results value` | Capture the return value of the last expression |
| `:results silent` | Run the block but don't insert results |
| `:eval never` | Show the block in the export but never execute it |
| `:exports both` | Show both the code and its results in the HTML |
| `:exports code` | Show only the code (default) |
| `:exports results` | Show only the results |
| `:exports none` | Show neither (useful for setup blocks) |

**Supported languages**

This repo has Python, R, shell, and Emacs Lisp enabled in `publish.el`. To add another language, add it to `org-babel-do-load-languages` in `publish.el`:

```elisp
(org-babel-do-load-languages
 'org-babel-load-languages
 '((python      . t)
   (R           . t)
   (shell       . t)
   (emacs-lisp  . t)
   (ulia       . t)   ; add new languages here
   (sql         . t)))
```

Then add the runtime to `flake.nix` if it isn't already there.

**Named blocks**

You can give a block a name and call it from elsewhere in the same document:

```org
#+NAME: compute-mean
#+begin_src python :var data='[1,2,3,4,5]' :results value
return sum(data) / len(data)
#+end_src

#+CALL: compute-mean(data='[10,20,30]')
```

`#+CALL:` re-runs the named block with different arguments and inserts the result inline. This is useful when the same computation needs to appear with multiple inputs across one page.

**What happens during export**

When `org-publish` runs, every code block (that isn't marked `:eval never`) is executed. The output replaces or creates the `#+RESULTS:` block immediately below it. These results are then rendered inside a styled `<div class="results">` in the HTML.

---

## #+INCLUDE: Single Source of Truth

`#+INCLUDE` pulls another file's content into the current document at export time. The included file is never published on its own as a standalone page — it only appears as embedded content inside whatever pages include it.

**Basic usage**

```org
#+INCLUDE: "fibonacci.org" :minlevel 2
```

**What `:minlevel 2` does**

It demotes all headings in the included file by one level. So a `* Heading` in the snippet becomes `** Heading` inside the including page, nesting it naturally as a subsection. Without `:minlevel`, heading levels from the snippet and the host document can clash.

**Including the same snippet in multiple pages**

```org
# In algorithms/index.org:
#+INCLUDE: "fibonacci.org" :minlevel 2

# In cs-fundamentals/index.org:
#+INCLUDE: "../algorithms/fibonacci.org" :minlevel 2
```

Both pages render the same content. Edit `fibonacci.org` once and both update on the next build.

**Including a specific section only**

```org
#+INCLUDE: "large-file.org::*Results" :only-contents t :minlevel 2
```

`::*Results` targets just the heading named "Results" and its subtree. `:only-contents t` strips the heading line itself, including only the content beneath it.

**Including specific lines**

```org
#+INCLUDE: "data.org" :lines "10-25"
```

---

## Emacs Interactive Commands

These commands work when you have a `.org` file open in Emacs. They are for interactive editing and testing — the batch build does not require you to know them.

| Keys | Context | What it does |
|---|---|---|
| `TAB` | On a heading | Cycle fold state: folded → children visible → fully open |
| `S-TAB` | Anywhere | Cycle global fold state for the whole document |
| `C-c C-c` | On a `#+begin_src` block | Execute the block and insert/update `#+RESULTS:` below it |
| `C-c '` | On a `#+begin_src` block | Open the block in a dedicated buffer with full language mode |
| `C-c C-x C-v` | Anywhere | Toggle inline display of images |
| `C-c C-l` | Anywhere | Insert or edit a link interactively |
| `C-c C-o` | On a link | Open the link (file, URL, etc.) |
| `C-c C-e h h` | Anywhere | Export the current file to HTML (opens in browser) |
| `C-c C-e` | Anywhere | Open the full export dispatcher menu |
| `M-RET` | On a heading or list | Insert a new item at the same level |
| `M-RIGHT` / `M-LEFT` | On a heading | Demote / promote the heading one level |
| `C-c C-t` | On a heading | Cycle TODO state (TODO → DONE → blank) |

> **Note on keybindings:** If you use Doom Emacs or Spacemacs, many of these are remapped. `C-c` actions are typically under `SPC m` in Doom. The underlying commands are the same; only the key sequences differ.

---

## How to Add a New Snippet

A snippet is a single `.org` file covering one concept. It lives inside a subject folder and gets pulled into that folder's `index.org`.

**1. Create the file**

```bash
# Example: adding a binary search snippet to Algorithms
touch content/algorithms/binary-search.org
```

**2. Write the snippet**

```org
#+TITLE: Binary Search
#+OPTIONS: toc:nil num:nil

* Binary Search

Searches a sorted list in O(log n) time by repeatedly halving the search space.

#+NAME: binary-search
#+begin_src python :results output
def binary_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1

data = list(range(0, 100, 5))
print(f"List: {data}")
print(f"Index of 35: {binary_search(data, 35)}")
print(f"Index of 99: {binary_search(data, 99)}")
#+end_src
```

**3. Include it in the section's index**

Open `content/algorithms/index.org` and add:

```org
* Searching

#+INCLUDE: "binary-search.org" :minlevel 2
```

**4. Rebuild**

If the dev server (`just run`) is running, saving is enough — it rebuilds and reloads automatically. Otherwise rebuild by hand:

```bash
emacs --batch -l publish.el -f org-publish-all
```

The snippet now appears as a subsection of the Algorithms section. It also has its own standalone page at `/algorithms/binary-search.html`.

---

## Adding & Managing Pages

A **page** is a directory with an `index.org`; a top-level page is a section. You don't create these by hand or edit navigation directly — the `just` recipes (backed by `serve.py`) keep `content/`, `nav.json`, and `public/` in sync for you and rebuild the site automatically.

**Add a page**

```bash
just new-page "Physics"                            # new top-level section
just new-page "Kinematics" physics                 # nested under Physics
just new-page "Gradient Descent" ai/ml
```

By default the title becomes both the nav label and the URL slug (`"Gradient Descent"` → `gradient-descent`). The command:

1. Scaffolds `content/<parent>/<slug>/index.org` with the standard page header (title, author, date, and the LaTeX/`hl` macro setup).
2. Appends the entry to `nav.json` — under the parent you named, or at the top level if you omit it.
3. Runs a full rebuild, so the new page appears in the sidebar **and** in the homepage section index on every page.

The parent argument is a `content/` path (e.g. `ai/ml`); omit it for a top-level section. The parent page must already exist. Navigation is sorted alphabetically by label at every level at build time (Home always first), so the order of entries in `nav.json` doesn't matter — just their nesting.

**Title vs. path**

A page has two names that are independent of each other: its **title** (the `#+TITLE:` and nav label — what the sidebar, page heading, breadcrumbs and tag graph show) and its **slug** (its directory under `content/`, which is also its URL — what you type in `just` commands). Usually the slug is just the slugified title, but a long title can live at a short path: "Machine Learning" lives at `ai/ml`.

```bash
just new-page "Operating Systems" "" "" os        # pick the slug up front (4th argument)
just set-slug ai/machine-learning ml              # change only the slug of an existing page
```

`rename-page` respects that choice: it re-derives the slug from the new title only when the current slug was derived from the old title. A hand-picked slug is kept across renames unless you pass a new one as a third argument. Slugs must already be in canonical form (lowercase letters, digits and single hyphens). Changing a slug changes the page's URL, and that changes its quiz question ids too. `question-ratings.json` is carried over automatically. Spaced-repetition history held in a browser's localStorage is not, so those cards start over.

**Rename, move, or delete a page**

Each of these takes the page's `content/` path and rewrites `nav.json`, the source under `content/`, and the already-built output under `public/`, then rebuilds:

```bash
just rename-page statistics/likelihood "Maximum Likelihood"   # new title (+ slug, if it was title-derived)
just rename-page ai/ml "Statistical Learning" stat-learning   # new title and an explicit slug
just set-slug    ai/ml machine-learning                       # new slug only
just move-page   statistics/likelihood ai                     # reparent (omit parent for top level)
just delete-page ai/ml                          # remove the page and everything nested under it
```

Any pages nested under the target move, rename, or delete along with it, and their nav entries are updated accordingly. Moves and renames also rewrite relative `[[file:...]]` links in every `.org` file, both links into the moved pages from elsewhere and links out of them, so cross-references keep resolving.

**Why this is the only thing you touch**

The sidebar tree, its collapse behavior, the active-link highlight, and the homepage section index are all derived from `nav.json` at build time by `publish.el`. Because these recipes maintain `nav.json` for you, adding or reorganizing pages never means editing `publish.el` or any per-page navigation markup.

---

## Tagging Pages

The sidebar is a tree, so every page sits in exactly one place. Tags are the other way through the wiki: a page lists the subjects it touches, and any two pages sharing a subject are linked no matter which sections they live in. Week 5 of the Machine Learning lectures, the probability page on entropy, and a quiz that reuses the same idea can all carry `entropy` and find each other.

A page declares its tags with one keyword in its `.org` source:

```org
#+TITLE: 5 Tree Learning
#+AUTHOR: Ben Heinze
#+DATE: 2026-09-21
#+TAGS: machine-learning, decision-trees, week-5, entropy
```

You don't have to write that line by hand:

```bash
just tag-page ai/ml/lectures/5-tree-learning week-5 entropy
just tag-page algorithms/fibonacci dynamic-programming,memoization
just untag-page ai/ml/lectures/5-tree-learning entropy
just new-page "Gradient Descent" ai/ml "optimization, week-3"
```

The path is a `content/` path, and unlike the page recipes it accepts both shapes of page: a directory holding an `index.org`, and a standalone snippet page like `algorithms/fibonacci` that is `#+INCLUDE`d elsewhere but also publishes on its own.

Tags are slugs, normalized the same way page titles are — lowercased, with runs of punctuation and spaces collapsed to single hyphens. So write multi-word tags hyphenated (`dynamic-programming`); `just` splits variadic arguments on whitespace whatever you quote, so a phrase would land as two separate tags.

**Browsing and searching by tag**

```bash
just list-tags              # every tag and how many pages use it, most-used first
just list-tags ai/ml   # one page's tags
just list-tags --untagged   # every page with no tags yet — the backfill worklist
```

Once tags exist, four things pick them up automatically on the next build:

1. **Chips under the page title** on every tagged page, each linking to that tag.
2. **The `/tags/` page** (in the sidebar) — every tag with its page count, and a per-tag list of the pages carrying it.
3. **The subject graph**, the *Graph* tab on that same page — see below.
4. **Search** — `tag:week-5` in the Ctrl/Cmd-K overlay lists that tag's pages; combine it with text (`tag:week-5 entropy`) to narrow a normal search to tagged pages only.

**The subject graph**

`nav.json` is a tree, so every page hangs in exactly one place. The graph is the other view of the same wiki: each tagged page is a vertex, and two pages are joined whenever they share a tag — the more tags in common, the harder the edge pulls them together. Clusters form on their own, and they are the honest ones: the algorithms pages pull into a knot, the OS lectures chain off to one side, the ML and probability notes overlap wherever entropy or likelihood shows up in both.

It reads like a map. Each top-level section gets its own color, and once a section opens up its pages sit inside a soft tinted blob with the section's name above it. Edges are drawn bolder the more specific the tags behind them: two pages sharing a rare tag like `entropy` are joined firmly, while a link made only of a broad tag like `machine-learning` stays faint, so a big subject doesn't turn into a hairball.

**Zooming reveals more.** Scroll, pinch or use the +/− buttons, and the camera really zooms. Zoomed out, every section is a single vertex sized by how many pages it holds, and all the tag links between two sections merge into one edge. As you zoom in, each section opens on its own once its subsections have room on screen: spread-out sections open first and dense knots last, the way a map reveals street names district by district. Pages slide out of the spot their section occupied, and fold back into it when you zoom out.

That transition is a tween between two known arrangements, never a live re-simulation, so nothing jitters. The page layout is solved once when the graph loads (deterministically, so it looks the same on every visit), and every section's position is the centroid of its pages.

**Exploring:**

- **Click** a page or section to open the details panel: its breadcrumb, its tags, and every connected page together with the tags they share. Click a connected page to fly to it. **Double-click** a page (or use *Open page*) to go there. Clicking a section also flies into it.
- **Hover** an edge to see exactly which tags link the two ends.
- **Search** (press `/`) finds any page or section and flies the camera to it.
- **Focus** (in the panel) fades everything except the selected page's neighborhood, one or two hops out.
- **Tag filter:** pick several tags and match *Any* or *All* of them. *Color: Tags* recolors the pages by the selected tags, so you can see where two subjects overlap.
- **Drag** a page or section to move it, or drag the background to pan. The ↺ button puts everything back. `0` fits the whole wiki, and `Esc` clears focus, selection and filters in that order.

The state lives in the URL, so a view can be bookmarked or linked: `/tags/#graph?sel=algorithms/spanning-trees/kruskal&focus=1`.

**Related pages.** Every tagged page also ends with a small *Related pages* graph. It puts the page in the middle with everything sharing a tag around it (closer means more tags in common), plus a faint outer ring of pages two steps away. Underneath is a plain list of the same neighbors with their shared tags, and *Open in full graph* jumps to the page focused in the big graph.

The levels come from the `content/` path, so this keeps working as the wiki grows: at 300 pages the zoomed-out view is still a handful of sections. Section vertices are titled from `nav.json`, so a section reads "AI" and "NISL" rather than a de-slugified "Ai" and "Nisl".

The code is in three dependency-free files in `static/`:

- `graph-core.js` holds the model, the layout, the palette and the drawing helpers.
- `graph-view.js` is the full graph.
- `local-graph.js` is the per-page mini graph, injected by `wiki-inject-tags` in `publish.el`.

All three read `public/tag-index.json`. Section colors come from `--graph-c1` to `--graph-c8` in `style.css`, which has a separate set of values for the dark theme.

**Private pages and the graph**

A page marked private (`just page-visibility job private`) is a full participant in the local graph — it appears as a vertex, carries its tags, and links to whatever it shares them with — and is absent from the deployed one entirely: no vertex, no tags, no section label, no search record, no link. Tagging a private page is safe.

That separation is not one gate but several. The `:exclude` regexp stops the page's HTML being written; then the sidebar, the homepage table, the search index, the learn deck, the quiz bank and the tag manifest each have to filter it again — the index passes especially, since they walk `content/` themselves and bypass `org-publish`'s `:exclude` entirely. A miss in any one of them would be silent.

So rather than trust all of them, `wiki-assert-no-private-leak` runs last and audits the finished `public/` tree: no published files under a private path, no mention of it in any manifest, no page linking to it. If it finds anything it aborts with a non-zero exit, which fails the GitHub Pages workflow at the build step so nothing is deployed. It only runs when `WIKI_INCLUDE_LOCAL` is unset — locally, private pages are published on purpose.

**Keeping the vocabulary clean**

Typos are what quietly break this: `week5` and `week-5` become two unrelated subjects, and the pages you meant to link stay unlinked. So a tag that closely resembles one already in use stops and asks, since the near miss is almost certainly what you meant:

```
$ just tag-page ai/ml/lectures/4-learning-theory week5
content/ai/ml/lectures/4-learning-theory/index.org
  "week5" looks like "week-5" (1 page) — nothing changed.
  Use the existing tag, or re-run with --new to keep it separate.
```

A tag that resembles nothing is just a new subject — it's noted and applied, no ceremony. `--new` forces a near miss through when you really do mean two separate tags.

One wrinkle worth knowing: `#+TAGS:` is also a real Org keyword, which interactively feeds heading-tag completion. It has no effect on the build or the published site, but inside Emacs `C-c C-q` will offer these as candidates. Pinning `org-tag-alist` in `.dir-locals.el` is the fix if that ever gets annoying.

---

## Turning a Lecture PDF into Notes

Slide decks and handouts arrive as PDFs. Drop them in `temp/`; the full step-by-step workflow (where each goes, viewing slides, cropping figures, style, verification) lives in [`pdf-parsing.org`](pdf-parsing.org). `just parse-pdf` dumps one to text so you can write notes against it instead of squinting at a viewer:

```bash
just parse-pdf "unparsed_pdfs/Week 5 Notes.pdf"        # → parsed_pdfs/Week 5 Notes.txt
just parse-pdf "unparsed_pdfs/Week 5 Notes.pdf" --pages 12,13
just parse-pdf "unparsed_pdfs/Week 5 Notes.pdf" --forms
```

Every line is prefixed with its font size and x offset, which is what makes the dump usable: the largest size on a page is that page's title, and the x offsets recover the bullet nesting levels. `--plain` drops the prefix when you just want to read the prose. `--forms` additionally reads Form XObjects, which is where diagram labels and figure captions live — off by default because it also pulls in decorative furniture.

`pdftext.py` is self-contained (no poppler, no third-party packages). It handles object streams, the page tree, `/ToUnicode` CMaps, and — for the Identity-H subset fonts PowerPoint emits, whose `/ToUnicode` is only a stub — the embedded TrueType `cmap` table.

**One limitation to plan around:** how much of an equation survives depends on the font. Where a math font maps its italic variables into Unicode's Mathematical Alphanumeric block, they come through as those astral italics (`𝑤 = 𝑡𝑖𝑚𝑒 𝑠𝑝𝑒𝑛𝑡 𝑖𝑛 𝑡ℎ𝑒 𝑠𝑦𝑠𝑡𝑒𝑚`), so a formula set entirely in one of those is usable as-is. But a font with a sparse `/ToUnicode` covering the operators and not the variables carries no `post` table to fall back on: there, operators, relations and structure come through (`∑ ∈ ≥ ∨ ⇒ ℋ θ`) and the variable letters do not. PowerPoint decks routinely mix both. When a dump's formulas come out as structure without names, reconstruct them from the surrounding prose, which names the quantities, rather than expecting to lift them verbatim.

---

## Citations & Bibliography

Citations use Org's built-in `org-cite` system, backed by a single shared
`main.bib` at the repo root. There is no per-page `#+bibliography:` keyword to
maintain — `publish.el` points every page at `main.bib` globally, and renders
citations/bibliographies in numeric style (`(1)`, `(2, 3)`, ...).

**Adding a reference to a page**

```org
This idea comes from Koller and Friedman [cite:@kollerBook].

Multiple sources at once: [cite:@perreaultPhD;@perreaultPBL]
```

The `@key` must match a BibTeX entry key in `main.bib`.

**Printing the bibliography**

End any page that cites something with:

```org
* References

#+print_bibliography:
```

At export time, `#+print_bibliography:` is replaced with a numbered list of
every reference cited on that page, resolved from `main.bib`.

**Adding a new source**

Add a BibTeX entry to `main.bib` (any standard entry type — `@book`,
`@article`, `@inproceedings`, `@phdthesis`, etc.) with a unique key, then cite
it with `[cite:@key]` from any page.

**Editing interactively in Emacs**

`.dir-locals.el` at the repo root points `org-cite-global-bibliography` at
`main.bib` for interactive buffers too, so `C-c C-x C-@` inserts a citation
via completion, and following a `[cite:@key]` link (`C-c C-o`) jumps to its
entry in `main.bib`. The first time you open a file in this repo after this
was added, Emacs will ask once whether to trust that `.dir-locals.el` — answer
yes (it only sets a variable, no arbitrary code runs beyond that).

**Editing interactively in Neovim**

Two LuaSnip snippets (Tab/`<C-n>`-expanded, not auto-firing) cover the same
syntax: `cite` inserts `[cite:@key]`, and `refs` inserts the `* References` /
`#+print_bibliography:` footer. See the [Org Cheatsheet](/org-cheatsheet/index.html)
page's "Citations" section for the full trigger table.

Neovim can also export a page straight to PDF (`<Space>oe`), independent of
this site's HTML build. `nvim/scripts/org-pdf-export.el` wires up the
`natbib` citation processor for that export path (plain `bibtex`, run
automatically as an extra `latexmk` pass — no `biber` install needed) and
points it at the same repo-root `main.bib`, so no per-page setup is required
there either. One gotcha: citing a key that isn't in `main.bib` yet doesn't
error — `latexmk` still produces a PDF, but the in-text mark silently renders
as `[?]`, so it's worth glancing at the reference list after exporting.

---

## Building the Site

**During development**, just run the dev server and let it build for you:

```bash
just run
```

It rebuilds on every save and live-reloads open pages (see [Getting Started](#getting-started)). The commands below are for one-off builds or when you're not running the server.

**Standard build** (only rebuilds files that changed since the last build):

```bash
emacs --batch -l publish.el -f org-publish-all
```

**Force full rebuild** (re-executes all Babel blocks, regenerates all HTML):

```bash
emacs --batch -l publish.el --eval "(org-publish-all t)"
```

Use the force rebuild when you change `publish.el` or `style.css`, since those changes don't modify the `.org` source files and won't trigger an incremental rebuild.

**Serve the output:**

```bash
python3 -m http.server 8080 --directory public/
```

Then open `http://localhost:8080`.

---

## Initial Project Setup Notes

> These notes document how this repo was bootstrapped from scratch. Keep for reference when starting future Nix projects.

First steps, create a flake.nix file, open it, hit `space y y`, then use the snippet `basic-flake`.
Next, create a .envrc file, and use `space y y` to get the `envrc` snippet.
Save them, then use `direnv allow` within the repo. You may get an error since flake.nix isn't added to the github repo. Fix that, then test `direnv allow` is working by typing `hello` into the console. Nice!
