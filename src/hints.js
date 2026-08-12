// Tooltip copy for every option in the UI.
// Kept out of App.jsx so the markup stays readable — each entry explains what
// the option does, why it exists, and when you'd want to change it.

export const HINTS = {
  // ─── Include: what ends up in the output ───────────────────────────────────
  includeIds:
    'Adds the WordPress database ID, URL slug, author name, publish date, parent ' +
    'ID, menu order and sticky flag to each item. You want these if you plan to ' +
    'migrate the data somewhere else or link items back to the original site. ' +
    'You can leave them out if you only want a clean reading corpus for an LLM.',

  includeExcerpt:
    'Adds the post\'s hand-written summary — the Excerpt box in the WordPress ' +
    'editor — as an "excerpt" field. It is a useful short description when you ' +
    'want a quick overview of each item without the full body. Harmless when ' +
    'empty, which is common since many sites never fill it in.',

  includeMetadata:
    'Includes taxonomies and custom fields. Taxonomies are the ways WordPress ' +
    'groups content — categories and tags, plus any custom ones a plugin adds ' +
    'such as download_category or product_cat. Custom fields (known as post ' +
    'meta) are arbitrary key/value pairs attached to a post. Turn this off for ' +
    'the leanest possible text-only output.',

  includeComments:
    'Adds approved reader comments as a "comments" array with the author, date ' +
    'and text of each one. Comments marked as spam, pending or unapproved are ' +
    'always skipped. On by default so nothing is lost; turn it off if a busy ' +
    'blog\'s comment text is swamping your actual post text.',

  includeAttachments:
    'Attachments are your media library — one entry per uploaded image or file. ' +
    'They contain no readable content, only filenames, URLs, EXIF data and ' +
    'image-size metadata, but on an image-heavy site they can be thousands of ' +
    'items. On by default; turn it off if you want text only and do not need a ' +
    'media inventory.',

  includeRevisions:
    'Revisions are WordPress\'s edit history: it saves a full copy of a post ' +
    'every time you press update, so a single page can carry dozens of ' +
    'near-identical copies. On many sites they are the single largest thing in ' +
    'the export. On by default, because nothing is withheld from you unless you ' +
    'ask — turn it off when the duplicates are bloating your file and you do ' +
    'not need edit history.',

  includeEmptyContent:
    'Keeps items whose body text is empty once cleaning has finished. Leave ' +
    'this on if you are extracting orders, licences or other record-style ' +
    'items, since those legitimately carry no body text and all their value is ' +
    'in the metadata. Turn it off when you want a pure text corpus.',

  // ─── Exclude: what gets stripped out ───────────────────────────────────────
  stripHtml:
    'Removes all HTML markup and keeps only the readable text. WordPress stores ' +
    'every post as HTML, so "<p>Hello <b>world</b></p>" becomes "Hello world". ' +
    'Tags, class names and inline styles all go. It also deletes <script> and ' +
    '<style> blocks entirely, so raw JavaScript and CSS never leak into your ' +
    'text as garbage. Turn this off only if you specifically need the original ' +
    'markup preserved.',

  removeShortcodes:
    'Strips WordPress shortcodes — the square-bracket placeholders such as ' +
    '[gallery ids="1,2"], [contact-form-7 id="99"] or [vc_row]. These are ' +
    'instructions for plugins to render something at page-load time, not ' +
    'readable content, so to a language model they are pure noise. Only the ' +
    'brackets and their attributes are removed; any real text sitting between ' +
    'an opening and closing pair is kept.',

  cleanWhitespace:
    'Collapses every run of spaces, tabs and newlines into a single space, and ' +
    'trims the ends. The WordPress editor leaves a lot of indentation and blank ' +
    'lines behind, and stripping HTML leaves more. This commonly removes 10-20% ' +
    'of the characters without changing a single word.',

  stripDataUris:
    'Removes base64-encoded images that are embedded directly inside post ' +
    'content, which look like "data:image/png;base64,iVBORw0KGgo...". A single ' +
    'inline screenshot can be several megabytes of meaningless characters that ' +
    'would otherwise dominate your output and burn a huge number of tokens. ' +
    'The surrounding text is left untouched.',

  dropBuilderMeta:
    'Page builders such as Elementor, WPBakery, Divi, Beaver Builder, Fusion, ' +
    'Oxygen, Brizy and Themify store an entire page layout as one enormous ' +
    'serialized or JSON blob in a custom field. It is frequently ten times the ' +
    'size of the actual words on the page, and worse, it duplicates text you ' +
    'already have in the post body. On a builder-heavy site this single option ' +
    'is usually the biggest size win available.',

  dropSeoMeta:
    'Removes fields added by SEO plugins — Yoast, Rank Math, All in One SEO and ' +
    'SEOPress. That means meta titles, meta descriptions, focus keywords, ' +
    'readability scores, social sharing settings and sitemap flags. All of it ' +
    'is aimed at search engines and tells a language model nothing it cannot ' +
    'already read from the content itself.',

  dropInternalMeta:
    'Removes WordPress\'s own bookkeeping fields: _edit_lock and _edit_last ' +
    '(which user had the editor open, and when), _thumbnail_id, _wp_old_slug, ' +
    'cached _oembed_ responses, _menu_item_ plumbing and expired transients. ' +
    'None of it is content — it is the database talking to itself.',

  dropSerializedMeta:
    'Drops any custom field whose value is stored in PHP\'s serialized format, ' +
    'which looks like a:3:{i:0;s:5:"hello";}. A language model cannot read these ' +
    'reliably and they are often long. This is off by default because some ' +
    'genuinely useful data is stored this way. Every Easy Digital Downloads ' +
    'field is always kept regardless of this setting.',

  dropNoiseTypes:
    'Removes site plumbing that is structure rather than content: ' +
    'nav_menu_item (menu links), wp_template, wp_template_part and wp_block ' +
    '(block-theme scaffolding), custom_css, customize_changeset, oembed_cache ' +
    'and scheduled actions. Off by default, so every post type in your export ' +
    'reaches the output. Easy Digital Downloads types are never removed by ' +
    'this, even if you turn it on.',

  // ─── Filters ───────────────────────────────────────────────────────────────
  postStatus:
    'Keep only items with this WordPress status. "Published" is live content ' +
    'visible on the site. "Drafts" are unfinished and never published. ' +
    '"Pending" are drafts submitted for review. Leave it on All to keep ' +
    'everything.',

  postType:
    'Keep only one post type. Every post type in your file is preserved until ' +
    'you choose one here — this is the deliberate way to narrow the output, not ' +
    'something the parser decides for you. The list is filled in automatically ' +
    'after your first parse, using the types actually found in your file, so ' +
    'you only ever see options that exist in your data. Filtering to a single ' +
    'type also makes the TOON output much more compact, because every row then ' +
    'shares one shape.',

  // ─── Output tabs ───────────────────────────────────────────────────────────
  json:
    'Standard JSON: every field name repeated on every item, fully nested, and ' +
    'lossless. Use this when another program will read the file, or when you ' +
    'need the exact structure back.',

  toon:
    'TOON (Token-Oriented Object Notation) writes each field name once in a ' +
    'header row and then lists the values like a spreadsheet, which typically ' +
    'costs 30-60% fewer tokens than the same data as JSON. Items are grouped by ' +
    'post type so each group forms one clean table, and nested values are ' +
    'flattened into single cells. That flattening is deliberately lossy — use ' +
    'TOON for feeding a model, and JSON when you need to convert the data back.',

  markdown:
    'Plain readable Markdown with a heading per item. Best when you are pasting ' +
    'a handful of articles into a chat window and want a human to be able to ' +
    'read it too. Least efficient of the three for bulk data.',
}
