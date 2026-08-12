# WordPress XML Extractor

A React app that parses WordPress XML export files and extracts clean content — ready for LLMs, data analysis, or migration. Supports all post types including Easy Digital Downloads (EDD) products, orders, and licenses.

---

## Features

- **Every post type preserved** — auto-detects and keeps every `wp:post_type` in the file (post, page, download, edd_payment, and every plugin or theme type) until you deliberately filter to one
- **Full EDD support** — sales, pricing, orders, licenses, discounts and logs, with every EDD meta key kept regardless of any cleaning option
- **All taxonomies** — captures every taxonomy domain (`category`, `post_tag`, `download_category`, `product_cat`, etc.)
- **Post meta** — extracts all `wp:postmeta` key/value pairs per item
- **Optional noise removal** — page-builder layouts, SEO plugin fields and WordPress internals, all opt-out
- **Flexible output** — Preview, JSON, TOON, and Markdown tabs
- **Token-efficient TOON** — roughly 30–55% fewer tokens than the same data as JSON
- **Skip report** — shows exactly how many items were dropped and why
- **Download or copy** — export the full file or copy it to clipboard

---

## Getting Started

### Requirements

- Node.js 18+
- npm 9+

### Install

```bash
npm install
```

### Run in development

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## How to Use

### 1. Export your WordPress site

In your WordPress admin go to:

**Tools → Export → All content → Download Export File**

This gives you a `.xml` file (WXR format).

### 2. Upload the file

Drag and drop the `.xml` file onto the upload zone, or click **Choose XML File** to browse.

### 3. Set extraction options

Options are split into two panels. Ticking something on the **left** adds it to the output; ticking something on the **right** strips it out. Every option has a `?` tooltip explaining what it does.

**Include** — what ends up in the output

| Option | Default | Description |
|--------|---------|-------------|
| IDs, slug, author, dates | On | Adds `postId`, `slug`, `author`, `postDate`, `parent`, `menuOrder`, `isSticky` |
| Excerpts | On | Adds the hand-written excerpt as an `excerpt` field |
| Taxonomies & custom fields | On | Includes taxonomies, post meta, and EDD fields |
| Approved comments | On | Spam and pending comments are always skipped |
| Attachments (media library) | On | Filenames and EXIF, no readable content |
| Revisions | On | Full copies of a post saved on every update — usually the biggest thing in an export |
| Items with no content | On | Keeps metadata-only records such as orders and licences |

**Exclude** — what gets stripped out

| Option | Default | Description |
|--------|---------|-------------|
| HTML tags, scripts & styles | On | Keeps only readable text; deletes `<script>`/`<style>` blocks entirely |
| Shortcodes | On | Strips `[shortcode]` syntax from content |
| Extra whitespace | On | Collapses runs of spaces and line breaks |
| Base64 images | On | Removes `data:image/...;base64,...` blobs embedded in content |
| Page-builder meta | On | Elementor, WPBakery, Divi, Beaver Builder, Fusion, Oxygen, Brizy, Themify layout blobs |
| SEO plugin meta | On | Yoast, Rank Math, All in One SEO, SEOPress fields |
| WordPress internal meta | On | `_edit_lock`, `_thumbnail_id`, `_oembed_*`, transients, menu plumbing |
| Serialized PHP meta | **Off** | Values like `a:3:{...}`. EDD data is always kept regardless |
| Menus, templates & editor scaffolding | **Off** | `nav_menu_item`, `wp_template*`, `wp_block`, `custom_css`, `customize_changeset`, `oembed_cache`. Never applies to EDD types |

> **Every post type is preserved by default.** Nothing is withheld on a guess about what you want — parse an export with the stock settings and the item count out equals the item count in. Narrow it deliberately with the Post Type dropdown or by unticking a box above.
>
> The **Exclude** options above (other than the last one) trim bytes *inside* an item; they never remove the item itself.

### 4. Filter (optional)

- **Post Status** — filter to Published, Drafts, or Pending only
- **Post Type** — populated automatically after parsing; pick a specific type (post, page, download, edd_payment, etc.) or leave as All Types. This is the intended way to narrow the output.

### 5. Parse

Click **Parse XML**. The stats bar will show:

- Items extracted
- Total word count
- Unique post types found
- Total taxonomy terms

### 6. Review output

Four tabs are available:

- **Preview** — card view with type badge, EDD fields, and a content snippet
- **JSON** — full structured JSON of all extracted items
- **TOON** — the same data as compact tables, for feeding to a model
- **Markdown** — plain-text Markdown, readable by humans

Large exports are truncated on screen (first 100 preview cards, first 300k characters of text). Downloads and clipboard always contain everything.

### 7. Export

- **Download JSON** — saves `wordpress-content-YYYY-MM-DD.json`
- **Download TOON** — saves `wordpress-content-YYYY-MM-DD.toon`
- **Copy** — copies the currently visible format to the clipboard

---

## JSON or TOON?

| | JSON | TOON |
|---|---|---|
| Token cost | Baseline | ~30–55% fewer |
| Lossless | Yes | No — nested values are flattened into cells |
| Best for | Migrations, scripts, anything that reads the file back | Pasting into an LLM prompt |

TOON writes each field name once in a header row and then lists values like a spreadsheet, instead of repeating every key on every record the way JSON does.

That saving only materialises when the rows are uniform, so this app groups items by post type and flattens each group before encoding. Filtering to a single post type makes it more compact still. On a mixed test fixture TOON came out 34% smaller than JSON; on 200 uniform product rows, 54% smaller.

One caveat worth knowing: handing TOON *non-uniform* data makes it **larger** than JSON, because it falls back to a verbose list form. That is why the TOON tab is a flattened projection rather than a direct encoding of the JSON.

For long-form article content specifically, the Markdown tab is often the better prompt format — most of the bytes are prose, and TOON's saving applies to field names, not to the text itself. TOON's advantage is largest on record-shaped data: orders, licences, products.

---

## JSON Output Shape

Each extracted item has this structure:

```json
{
  "title": "My Plugin",
  "link": "https://example.com/downloads/my-plugin/",
  "pubDate": "Mon, 01 Jan 2024 00:00:00 +0000",
  "status": "publish",
  "type": "download",
  "content": "Plugin description text...",
  "wordCount": 42,
  "postId": 20,
  "slug": "my-plugin",
  "author": "sagar",
  "postDate": "2024-01-01 00:00:00",
  "parent": null,
  "menuOrder": 0,
  "isSticky": false,
  "excerpt": "A short summary",
  "eddData": {
    "price": "29.00",
    "sku": "MY-PLUGIN",
    "downloadLimit": null,
    "productNotes": null,
    "files": "a:1:{...}"
  },
  "taxonomies": {
    "download_category": ["Plugins"],
    "download_tag": ["gutenberg", "blocks"]
  },
  "categories": ["Plugins"],
  "tags": ["gutenberg", "blocks"],
  "meta": {
    "_edd_price": "29.00",
    "_edd_sku": "MY-PLUGIN"
  }
}
```

`eddData` is `null` for non-EDD post types. `meta` and `taxonomies` are emptied when **Include taxonomies & meta** is unchecked, and the ID/slug/author group is omitted when **Include IDs** is unchecked.

The same product as TOON, grouped by post type:

```
download[1]{title,status,wordCount,slug,postId,link,price,sku,download_category,content}:
  My Plugin,publish,42,my-plugin,20,"https://example.com/downloads/my-plugin/","29.00",MY-PLUGIN,Plugins,Plugin description text...
```

---

## Why is my 30MB export only 9MB of output?

That is normal, and mostly not data loss. A WXR file is heavily padded:

- **XML tags and CDATA wrappers** — every field is wrapped in `<wp:post_type><![CDATA[...]]></wp:post_type>`. The scaffolding is often a third of the file.
- **HTML markup** — `<div class="...">` wrappers, inline styles and block comments vanish when HTML is stripped, while every readable word survives.
- **Page-builder meta** — a single Elementor layout blob can outweigh the page's actual text several times over.
- **SEO and internal meta** — Yoast/Rank Math fields, `_edit_lock`, transients and menu plumbing. The database talking to itself.

With the stock settings no *items* are removed at all — every post type, revision and attachment comes through, and the shrinkage above is all padding and per-field cleaning. The app shows a **skip report** after parsing that breaks down exactly how many items were dropped and why, so you can confirm nothing you wanted was removed. If a number looks wrong, untick the matching option and parse again.

---

## EDD Post Types

**All EDD data is preserved unconditionally.** EDD post types bypass every automatic skip, and every EDD meta key survives every drop rule — including "Serialized PHP meta" and any meta size cap. The only way to exclude them is to pick a different post type in the filter dropdown.

| Post Type | `eddData` fields |
|-----------|------------------|
| `download` | `price`, `variablePricing`, `variablePrices`, `defaultPriceId`, `sku`, `sales`, `earnings`, `downloadLimit`, `bundledProducts`, `buttonBehavior`, `hideButton`, `productType`, `productNotes`, `files` |
| `edd_payment` | `total`, `subtotal`, `tax`, `discount`, `currency`, `gateway`, `mode`, `number`, `purchaseKey`, `userEmail`, `userId`, `userIp`, `transactionId`, `paymentStatus`, `customerId`, `completedDate`, `unlimitedDownloads`, `paymentMeta` |
| `edd_license` | `licenseKey`, `status`, `expiration`, `downloadId`, `priceId`, `paymentId`, `customerId`, `activationLimit`, `activationCount`, `activeSites` |
| `edd_discount` | `code`, `amount`, `discountType`, `uses`, `maxUses`, `minPrice`, `startDate`, `expiration`, `productReqs` |
| `edd_log` | `logType`, `paymentId`, `priceId`, `customerId`, `userInfo`, `ip`, `file` |
| any other `edd_*` | *(all EDD meta, under `other`)* |

Every EDD meta key with no named field above is kept verbatim under `eddData.other`, so add-on fields (Software Licensing, Recurring, Commissions) are never lost to an incomplete list.

---

## Production Deployment

### Build

```bash
npm run build
```

Output goes to the `dist/` folder — a fully static site (HTML + JS + CSS), no server required.

### Preview the production build locally

```bash
npm run preview
```

Open [http://localhost:4173](http://localhost:4173).

---

### Deploy to Netlify

**Option A — Netlify CLI**

```bash
npm install -g netlify-cli
npm run build
netlify deploy --prod --dir=dist
```

**Option B — Netlify UI**

1. Push the repo to GitHub
2. Go to [netlify.com](https://netlify.com) → Add new site → Import from Git
3. Set build command: `npm run build`
4. Set publish directory: `dist`
5. Click Deploy

---

### Deploy to Vercel

```bash
npm install -g vercel
npm run build
vercel --prod
```

Or connect your GitHub repo at [vercel.com](https://vercel.com) — it auto-detects Vite and sets the correct build settings.

---

### Deploy to GitHub Pages

1. Install the plugin:

```bash
npm install --save-dev gh-pages
```

2. Add to `package.json` scripts:

```json
"scripts": {
  "deploy": "npm run build && gh-pages -d dist"
}
```

3. If the app is not at the root of your domain, set the base path in `vite.config.js`:

```js
export default defineConfig({
  base: '/your-repo-name/',
  plugins: [react()],
})
```

4. Deploy:

```bash
npm run deploy
```

---

### Deploy to a VPS / static file server (Nginx)

```bash
npm run build
scp -r dist/* user@your-server:/var/www/html/xml-extractor/
```

Nginx config:

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/html/xml-extractor;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

---

### Docker

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

Build and run:

```bash
docker build -t wp-xml-extractor .
docker run -p 8080:80 wp-xml-extractor
```

Open [http://localhost:8080](http://localhost:8080).

---

## Project Structure

```
xml-parser/
├── index.html          # Entry HTML
├── vite.config.js      # Vite config
├── package.json
└── src/
    ├── main.jsx        # React root
    ├── index.css       # Global styles + Paper Design tokens
    ├── App.jsx         # UI and all React state
    ├── App.module.css  # CSS Modules — Paper Design system
    ├── wxr.js          # WXR parsing, cleaning, exclusion rules, output projections
    ├── toon.js         # Standalone TOON encoder (no DOM, no React)
    └── hints.js        # Tooltip copy for every option
```

---

## Tech Stack

- **React 19** with Vite
- **CSS Modules** — Paper Design system (Roboto, Montserrat, PT Mono)
- No runtime dependencies beyond React — parsing uses the native browser `DOMParser`
