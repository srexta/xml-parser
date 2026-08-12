# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install      # Node 18+, npm 9+
npm run dev      # dev server on http://localhost:5173
npm run build    # static build to dist/
npm run preview  # serve the production build on http://localhost:4173
```

There is no test runner, linter, or formatter configured in this repo. Don't invent test commands.

`src/toon.js` is pure and imports nothing, so it can be exercised directly with `node`. `src/wxr.js` needs a DOM — to test it outside the browser, install `jsdom` in a scratch directory (not in this repo) and set `globalThis.DOMParser` before importing. Otherwise verify with `npm run dev` against a real WXR export.

## Architecture

A single-page, fully client-side React 19 + Vite app. No backend, no runtime dependencies beyond React. Parsing uses the browser's native `DOMParser`, so files never leave the user's machine.

| File | Role |
|------|------|
| `src/App.jsx` | All React state and UI. Presentational sub-components live here too. |
| `src/wxr.js` | WXR parsing, cleaning, exclusion rules, Markdown + TOON projections. Browser-only (`DOMParser`). |
| `src/toon.js` | Standalone TOON encoder. Pure — no DOM, no React. |
| `src/hints.js` | Tooltip copy, keyed by option name. |

`App.jsx` holds every piece of state; `wxr.js` and `toon.js` are pure-ish transforms it calls.

### Parse pipeline

`parseWxr(xmlDoc, opts)` in `src/wxr.js` walks every `<item>` and returns `{ items, detectedTypes, skipped, totalItems }`. Order matters:

1. **Type detection pass** — collects every `wp:post_type` into `detectedTypes`, which populates the Post Type dropdown.
2. **Skip checks** — attachments, revisions/`inherit` status, `NOISE_TYPES` (opt-in via `dropNoiseTypes`), then the status/type filters. Each increments a counter in `skipped`. **Every skip path except the explicit status/type dropdowns is bypassed for EDD types** — see `isEddType()`. Dropping a sale record is never an acceptable default, so any new skip path must check `isEdd` too.

`DEFAULT_OPTIONS` is deliberately split into two naming families, and the UI builds its two panels straight from them: anything the user can *add* is `include*`, anything that *strips* something is `strip*`/`remove*`/`clean*`/`drop*`. Keep new options on that convention and add them to `INCLUDE_OPTIONS` or `EXCLUDE_OPTIONS` in `App.jsx` — a key that doesn't exist in `DEFAULT_OPTIONS` renders an uncontrolled checkbox that silently does nothing.
3. **Content transforms** — `stripDataUris` → `stripHTML` → `removeShortcodes` → `cleanWhitespace`, in that order.
4. **Meta filtering** — `metaDropReason()` classifies each `wp:postmeta` key against the builder/SEO/internal pattern lists.
5. Items with no title, no content, and no meta are dropped.

The `skipped` counters exist so the UI can show *where* items went — the common support question is "my 30MB export produced a 9MB file, did it lose data?". Keep them accurate when adding a new skip path.

`buildEddData()` runs **after** meta filtering, which is safe only because `EDD_KEEP` short-circuits `metaDropReason()` ahead of every drop rule. `EDD_KEEP` is a *pattern* list (`/^_?edd/` and friends), not a key list, so add-on keys nobody has enumerated still survive — don't narrow it back to a fixed `Set`.

`EDD_FIELD_MAPS` only renames keys for readability. It is not a filter: `buildEddData()` sweeps every remaining EDD-flavoured meta key into `eddData.other` verbatim, so an unmapped field still reaches the output. Adding an entry to a map is a nicety, never a requirement for preservation. Both `toMarkdown` and `flattenForToon` flatten that nested `other` bag, so keep them in sync if its shape changes.

**Nothing is dropped by default.** Every item in the file reaches the output — revisions, attachments, menus, templates, comments, and every plugin post type. `DEFAULT_OPTIONS` reflects this: all `include*` flags are `true` and `dropNoiseTypes` is `false`. The only things that remove whole items are the explicit Post Type / Post Status dropdowns and the user unticking a box. Regression test: parse any export with defaults and `skipped` must be all zeros with `items.length === totalItems`.

The `drop*Meta` / `strip*` defaults stay `true` — those trim bytes *inside* an item without losing the item, which is the point of the tool. If you ever want to add a new default-on skip path for whole items, don't: make it an opt-in `drop*` option instead.

Taxonomies come from `<category>` elements grouped by their `domain` attribute, so any taxonomy is captured generically. `entry.categories` and `entry.tags` are backwards-compatible aliases for the `category` and `post_tag` domains.

### TOON output

`toon.js` implements the [TOON spec](https://github.com/toon-format/spec): scalars, inline primitive arrays, tabular arrays with one level of nested-uniform folding, list-form fallback, indentation-based objects. Not implemented: keyed tabular form (`[N:]`) and non-comma delimiters.

**TOON only beats JSON when rows are uniform.** Its saving comes from writing field names once in a header. Handing it raw `parseWxr` output does the opposite — mixed post types with nested `meta`/`taxonomies` and a null-or-object `eddData` are non-uniform, so it falls back to list form and lands *larger* than JSON. Measured on a mixed fixture: raw items were 14% **bigger** as TOON.

`toToonPayload()` fixes this by grouping items by post type and flattening each group to primitive-only columns. Measured after that change: 34% smaller on the mixed fixture, 54% smaller on 200 uniform rows. This projection is deliberately lossy (nested values are joined into single cells) — JSON remains the round-trip format.

`COLUMN_DENSITY` guards against the obvious failure mode: WordPress sites carry hundreds of one-off meta keys, and promoting each to its own column would produce a mostly-null table bigger than the JSON it replaced. Only keys present in a strict majority of a group's rows become columns; the rest collapse into a `metaOther` cell. The comparison is `>` not `>=` on purpose — a key in exactly half the rows still costs a half-empty column.

### Known quirks

- **`parsererror` tolerance** — EDD exports contain CDATA that can trigger a spurious `parsererror` node. The check only aborts when `parsererror` is present *and* no `<channel>` element exists. Don't tighten this to a plain `parsererror` check.
- **File is stashed on the DOM node** — drag-and-drop assigns the `File` to `fileInputRef.current._file` because a `File` can't be written to a real `<input type="file">`. Parsing reads `_file` first, then falls back to `files[0]`; the change handler clears `_file` so a browsed file wins over a previously dropped one.
- **`stripHTML` parses a document rather than setting `innerHTML`** — assigning `innerHTML` makes the browser resolve `<img src>`, which on a large export means thousands of network requests. It also removes `<script>`/`<style>` first, because their text nodes would otherwise survive into `textContent` as raw JS/CSS.
- **Render caps** — `PREVIEW_ITEM_LIMIT` and `TEXT_DISPLAY_LIMIT` cap what reaches the DOM; a 9MB string in a `<pre>` freezes the tab. Downloads and clipboard always use the full data. The output text for a tab is built lazily via `useMemo` keyed on `activeTab`, so switching tabs is what triggers serialization.
- Serialized PHP values are passed through as raw strings; nothing unserializes them.

### Not extracted

Channel-level data is currently ignored: site title/URL/description, the `wp:author` block, and `wp:category`/`wp:tag`/`wp:term` definitions (which carry term descriptions and parent relationships that the per-item `<category>` elements don't). Adding these would change the top-level output from an array to an object, which breaks the documented JSON shape — worth a deliberate decision, not a drive-by change.

## Styling

`src/index.css` holds the global reset plus the "Paper Design" CSS custom properties (colors, `--font-primary`/`--font-display`/`--font-mono`, spacing, radii, shadows). `src/App.module.css` is a CSS Module consuming those tokens. Add new colors/spacing as tokens in `index.css` rather than hard-coding values in the module.

Tooltips: `Hint` renders a `?` bubble shown on hover and keyboard focus. It sits *outside* the `<label>` so clicking it can't toggle the checkbox, and it must not be nested inside a `<button>` (interactive content inside a button is invalid HTML) — the output tabs show their explanation in a `.tabHint` line under the tab bar instead. Right-hand grid items pass `align="right"` so the bubble doesn't overflow the card.
