# WordPress XML Extractor

A React app that parses WordPress XML export files and extracts clean content — ready for LLMs, data analysis, or migration. Supports all post types including Easy Digital Downloads (EDD) products, orders, and licenses.

---

## Features

- **All post types** — auto-detects every `wp:post_type` in the file (post, page, download, edd_payment, edd_license, custom types)
- **EDD support** — extracts structured data for EDD products (price, SKU, files), orders (total, gateway, email, transaction ID), and licenses (key, status, expiration)
- **All taxonomies** — captures every taxonomy domain (`category`, `post_tag`, `download_category`, `product_cat`, etc.)
- **Post meta** — extracts all `wp:postmeta` key/value pairs per item
- **Attachments excluded by default** — opt-in checkbox to include them
- **Flexible output** — Preview, JSON, and Markdown tabs
- **Download or copy** — export the full JSON or copy it to clipboard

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

| Option | Default | Description |
|--------|---------|-------------|
| Strip HTML tags | On | Removes all HTML markup from post content |
| Remove shortcodes | On | Strips `[shortcode]` syntax from content |
| Clean whitespace | On | Collapses extra spaces and line breaks |
| Include metadata | On | Includes taxonomies, post meta, and EDD fields in the output |
| Include attachments | **Off** | Attachment post types are excluded by default |

### 4. Filter (optional)

- **Post Status** — filter to Published, Drafts, or Pending only
- **Post Type** — populated automatically after parsing; pick a specific type (post, page, download, edd_payment, etc.) or leave as All Types

### 5. Parse

Click **Parse XML**. The stats bar will show:

- Items extracted
- Total word count
- Unique post types found
- Total taxonomy terms

### 6. Review output

Three tabs are available:

- **Preview** — card view with type badge, EDD fields, and a content snippet
- **JSON Output** — full structured JSON of all extracted items
- **Markdown** — plain-text Markdown formatted for LLM input

### 7. Export

- **Download JSON** — saves `wordpress-content-YYYY-MM-DD.json` to your downloads
- **Copy to Clipboard** — copies the full JSON to paste anywhere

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

`eddData` is `null` for non-EDD post types. `meta` and `taxonomies` are omitted when **Include metadata** is unchecked.

---

## EDD Post Types

| Post Type | Badge | `eddData` fields |
|-----------|-------|------------------|
| `download` | Product | `price`, `sku`, `downloadLimit`, `productNotes`, `files` |
| `edd_payment` | Order | `total`, `gateway`, `userEmail`, `transactionId`, `paymentStatus`, `customerId`, `paymentMeta` |
| `edd_license` | License | `licenseKey`, `status`, `expiration`, `downloadId`, `paymentId` |
| `edd_log` | Log | *(raw meta only)* |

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
    ├── App.jsx         # Main component + all parsing logic
    └── App.module.css  # CSS Modules — Paper Design system
```

---

## Tech Stack

- **React 18** with Vite
- **CSS Modules** — Paper Design system (Roboto, Montserrat, PT Mono)
- No runtime dependencies beyond React — parsing uses the native browser `DOMParser`
