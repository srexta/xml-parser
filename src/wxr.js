// WordPress WXR (eXtended RSS) export parsing.
//
// Split out of App.jsx so the extraction rules live in one place. Everything
// here is browser-only (DOMParser); App.jsx owns all React state.

// ─── Content cleaning ─────────────────────────────────────────────────────────

// Parse as a document rather than assigning innerHTML on a live div: innerHTML
// makes the browser resolve <img src>/<iframe> and can fire network requests,
// which on a 30MB export means thousands of them. Also drops <script>/<style>,
// whose text nodes would otherwise survive into `textContent` as raw JS/CSS.
export function stripHTML(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const node of doc.querySelectorAll('script,style,noscript,template')) node.remove()
  return doc.body?.textContent ?? ''
}

export function removeShortcodes(text) {
  return text.replace(/\[\/?[a-z][\w-]*[^\]]*\]/gi, '')
}

export function cleanWhitespace(text) {
  return text.trim().replace(/\s+/g, ' ')
}

// Inline base64 images can be megabytes each and carry zero meaning for an LLM.
const DATA_URI = /\bdata:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]{100,}/gi
export function stripDataUris(text) {
  return text.replace(DATA_URI, '')
}

export function countWords(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

// ─── Meta classification ──────────────────────────────────────────────────────

// Page builders store their entire layout as one serialized/JSON meta value.
// On a builder-heavy site this is usually the single largest thing in the file
// and it duplicates content that is already in content:encoded.
const BUILDER_META = [
  /^_elementor/, /^_eael_/, /^_ele_/,
  /^_wpb_/, /^_vc_/, /^vc_/,
  /^_et_pb_/, /^_et_builder/, /^_et_gb_/,
  /^_fl_builder/, /^_fusion/, /^fusion_/,
  /^panels_data$/, /^_cornerstone/, /^_oxygen/, /^ct_builder/, /^_brizy/,
  /^_themify_/, /^_wp_page_template$/,
]

const SEO_META = [
  /^_yoast_wpseo_/, /^rank_math_/, /^_aioseo_/, /^_seopress_/,
  /^_genesis_/, /^_su_/, /^_wpseo/,
]

// WordPress bookkeeping — locks, caches, revision pointers, menu plumbing.
const INTERNAL_META = [
  /^_edit_lock$/, /^_edit_last$/, /^_wp_old_slug$/, /^_wp_old_date$/,
  /^_oembed_/, /^_wp_attachment_/, /^_thumbnail_id$/, /^_menu_item_/,
  /^_pingme$/, /^_encloseme$/, /^_transient_/, /^_site_transient_/,
  /^_wp_trash_meta_/, /^_wp_desired_post_slug$/, /^_edit_lock/,
]

// PHP serialized blobs: `a:3:{...}`, `O:8:"Class":...`, `s:5:"hello"`.
const SERIALIZED = /^(a:\d+:\{|O:\d+:"|s:\d+:")/

const matchesAny = (patterns, key) => patterns.some((re) => re.test(key))

// EDD fields we must keep even when they look serialized, private, or huge.
// This is a pattern list rather than a fixed key list on purpose: EDD core plus
// its add-ons (Software Licensing, Recurring, Commissions, Reviews) invent meta
// keys faster than any allowlist can track, and losing one silently loses sales
// or pricing data. Anything `edd`-flavoured survives every drop rule below.
const EDD_KEEP = [
  /^_?edd/,          // _edd_*, edd_* — core, and every add-on prefix
  /^_variable_pricing$/,
  /^_download_/,     // _download_limit and friends on legacy exports
  /^_commission/,    // EDD Commissions
]

/** True for any meta key that carries EDD sales, pricing, or license data. */
export const isEddMetaKey = (key) => matchesAny(EDD_KEEP, key)

/** Returns a reason string if this meta key/value should be dropped, else null. */
export function metaDropReason(key, value, opts) {
  if (isEddMetaKey(key)) return null
  if (opts.dropBuilderMeta && matchesAny(BUILDER_META, key)) return 'builder'
  if (opts.dropSeoMeta && matchesAny(SEO_META, key)) return 'seo'
  if (opts.dropInternalMeta && matchesAny(INTERNAL_META, key)) return 'internal'
  if (opts.dropSerializedMeta && SERIALIZED.test(value)) return 'serialized'
  if (opts.maxMetaLength > 0 && value.length > opts.maxMetaLength) return 'oversized'
  return null
}

// ─── Post types ───────────────────────────────────────────────────────────────

export const EDD_TYPES = new Set([
  'download', 'edd_payment', 'edd_license', 'edd_log', 'edd_discount',
  'edd_subscription', 'edd_commission', 'edd_review', 'edd_wish_list',
])

/**
 * EDD types are never noise — sales, pricing, and license records are the whole
 * point of an EDD export, so they bypass every skip path. Matching the `edd_`
 * prefix as well as the explicit set means add-on types we've never seen still
 * make it into the output.
 */
export const isEddType = (type) => EDD_TYPES.has(type) || type.startsWith('edd_')

// Types that are structurally noise for an LLM corpus: menu plumbing, editor
// bookkeeping, and theme scaffolding. Dropping these is now OPT-IN — a real
// export carries dozens of plugin post types (Downloads, Campaigns, Discounts,
// Portfolio, Testimonials…) and silently withholding any of them is worse than
// a larger file. `edd_log` used to live here; it is EDD's sales and
// file-download log, which is data, not noise.
export const NOISE_TYPES = new Set([
  'nav_menu_item', 'custom_css', 'customize_changeset',
  'oembed_cache', 'user_request', 'wp_global_styles', 'wp_navigation',
  'scheduled-action', 'wp_template', 'wp_template_part', 'wp_block',
  'shop_order_refund',
])

/**
 * Named projections of the EDD meta keys, so the common sales and pricing
 * fields get stable names in the output instead of raw `_edd_*` keys.
 *
 * This is a *convenience view*, never a filter: `buildEddData` always folds in
 * every remaining EDD meta key under `other`, so a key nobody mapped here still
 * reaches the output. Adding a field to a map below only gives it a nicer name.
 */
const EDD_FIELD_MAPS = {
  download: {
    price: '_edd_price',
    priceFallback: 'edd_price',
    variablePricing: '_variable_pricing',
    variablePrices: 'edd_variable_prices',
    defaultPriceId: '_edd_default_price_id',
    sku: '_edd_sku',
    sales: '_edd_download_sales',
    earnings: '_edd_download_earnings',
    downloadLimit: '_edd_download_limit',
    bundledProducts: '_edd_bundled_products',
    buttonBehavior: '_edd_button_behavior',
    hideButton: '_edd_hide_purchase_link',
    productType: '_edd_product_type',
    productNotes: '_edd_product_notes',
    files: '_edd_product_files',
  },
  edd_payment: {
    total: '_edd_payment_total',
    subtotal: '_edd_payment_subtotal',
    tax: '_edd_payment_tax',
    discount: '_edd_payment_discount',
    currency: '_edd_payment_currency',
    gateway: '_edd_payment_gateway',
    mode: '_edd_payment_mode',
    number: '_edd_payment_number',
    purchaseKey: '_edd_payment_purchase_key',
    userEmail: '_edd_payment_user_email',
    userId: '_edd_payment_user_id',
    userIp: '_edd_payment_user_ip',
    transactionId: '_edd_payment_transaction_id',
    paymentStatus: '_edd_payment_status',
    customerId: '_edd_payment_customer_id',
    completedDate: '_edd_completed_date',
    unlimitedDownloads: '_edd_payment_unlimited_downloads',
    // The serialized cart: line items, per-item prices, tax, and buyer details.
    paymentMeta: '_edd_payment_meta',
  },
  edd_license: {
    licenseKey: '_edd_license_key',
    status: '_edd_license_status',
    expiration: '_edd_license_expiration',
    downloadId: '_edd_license_download_id',
    priceId: '_edd_license_price_id',
    paymentId: '_edd_license_payment_id',
    customerId: '_edd_license_customer_id',
    activationLimit: '_edd_license_limit',
    activationCount: '_edd_sl_site_count',
    activeSites: '_edd_sl_sites',
  },
  edd_discount: {
    code: '_edd_discount_code',
    amount: '_edd_discount_amount',
    discountType: '_edd_discount_type',
    uses: '_edd_discount_uses',
    maxUses: '_edd_discount_max_uses',
    minPrice: '_edd_discount_min_price',
    startDate: '_edd_discount_start',
    expiration: '_edd_discount_expiration',
    productReqs: '_edd_discount_product_reqs',
  },
  edd_log: {
    logType: '_edd_log_type',
    paymentId: '_edd_log_payment_id',
    priceId: '_edd_log_price_id',
    customerId: '_edd_log_customer_id',
    userInfo: '_edd_log_user_info',
    ip: '_edd_log_ip',
    file: '_edd_log_file_id',
  },
}

/**
 * Projects EDD sales/pricing meta into named fields. Returns null only for
 * post types that carry no EDD data at all.
 *
 * Nothing is lost here: every EDD meta key that has no named mapping is kept
 * verbatim under `other`, so enabling a drop rule or meeting an unmapped add-on
 * key can never cost the user a sale record.
 */
export function buildEddData(type, meta) {
  const map = EDD_FIELD_MAPS[type]
  if (!map && !isEddType(type)) return null

  const data = {}
  const mapped = new Set()

  for (const [field, metaKey] of Object.entries(map ?? {})) {
    mapped.add(metaKey)
    data[field] = meta[metaKey] ?? null
  }

  // `price` on a download falls back to the unprefixed legacy key.
  if (type === 'download' && data.price === null) data.price = data.priceFallback
  delete data.priceFallback

  // Everything EDD-flavoured that no map claimed. Verbatim, raw key names.
  const other = {}
  for (const [key, val] of Object.entries(meta)) {
    if (mapped.has(key) || !isEddMetaKey(key)) continue
    other[key] = val
  }
  if (Object.keys(other).length) data.other = other

  return data
}

// ─── Defaults ─────────────────────────────────────────────────────────────────

// Two families, matching the two columns in the UI. Everything the user can
// add to the output is named `include*`; everything that strips something out
// is named `strip*` / `remove* `/ `drop*`. Keep that split — the UI builds its
// Include and Exclude panels straight from these names.
//
// DEFAULT: every post type in the export reaches the output. Nothing is
// withheld on a guess about what the user wants — the only things that remove
// whole items are the explicit Post Type and Post Status dropdowns, plus these
// checkboxes if the user unticks them. Content *cleaning* still defaults on;
// that trims bytes inside an item without losing the item itself.
export const DEFAULT_OPTIONS = {
  // Include — what ends up in the output
  includeIds: true,
  includeExcerpt: true,
  includeMetadata: true,
  includeComments: true,
  includeAttachments: true,
  includeRevisions: true,
  includeEmptyContent: true,

  // Exclude — what gets stripped out
  stripHtml: true,
  removeShortcodes: true,
  cleanWhitespace: true,
  stripDataUris: true,
  dropBuilderMeta: true,
  dropSeoMeta: true,
  dropInternalMeta: true,
  dropSerializedMeta: false,
  dropNoiseTypes: false, // menus, templates, editor scaffolding — off by default

  maxMetaLength: 0, // 0 = no cap
}

const text = (parent, tag) => parent.getElementsByTagName(tag)[0]?.textContent ?? ''

// ─── Main parse ───────────────────────────────────────────────────────────────

/**
 * @param {Document} xmlDoc  parsed WXR document
 * @param {object} opts      DEFAULT_OPTIONS shape plus { postStatus, postType }
 * @returns {{ items: object[], detectedTypes: string[], skipped: object, totalItems: number }}
 */
export function parseWxr(xmlDoc, opts) {
  const items = xmlDoc.getElementsByTagName('item')
  const detected = new Set()
  const skipped = {
    attachment: 0, revision: 0, noiseType: 0, status: 0, type: 0, empty: 0, emptyContent: 0,
  }
  let metaDropped = 0

  for (const item of items) {
    const t = text(item, 'wp:post_type')
    if (t) detected.add(t)
  }

  const results = []

  for (const item of items) {
    const type = text(item, 'wp:post_type') || 'post'
    const itemStatus = text(item, 'wp:status') || 'publish'

    // EDD records are sales data, so they bypass every heuristic skip below.
    // Only the explicit status/type dropdowns can exclude them.
    const isEdd = isEddType(type)

    if (type === 'attachment' && !opts.includeAttachments) { skipped.attachment++; continue }
    if (!isEdd && !opts.includeRevisions && type === 'revision') { skipped.revision++; continue }
    // `inherit` is WordPress's marker for revisions and attachment children.
    if (!isEdd && !opts.includeRevisions && itemStatus === 'inherit' && type !== 'attachment') {
      skipped.revision++
      continue
    }
    // Opt-in only: every other post type reaches the output by default.
    if (!isEdd && opts.dropNoiseTypes && NOISE_TYPES.has(type)) { skipped.noiseType++; continue }
    if (opts.postStatus && itemStatus !== opts.postStatus) { skipped.status++; continue }
    if (opts.postType && type !== opts.postType) { skipped.type++; continue }

    let content = text(item, 'content:encoded')
    if (opts.stripDataUris) content = stripDataUris(content)
    if (opts.stripHtml) content = stripHTML(content)
    if (opts.removeShortcodes) content = removeShortcodes(content)
    if (opts.cleanWhitespace) content = cleanWhitespace(content)

    // Taxonomies grouped by the `domain` attribute — works for any taxonomy.
    const taxonomies = {}
    for (const c of item.getElementsByTagName('category')) {
      const domain = c.getAttribute('domain') || 'category'
      const term = c.textContent.trim()
      if (!term) continue
      ;(taxonomies[domain] ||= []).push(term)
    }

    const meta = {}
    for (const m of item.getElementsByTagName('wp:postmeta')) {
      const key = text(m, 'wp:meta_key')
      if (!key) continue
      const val = text(m, 'wp:meta_value')
      if (metaDropReason(key, val, opts)) { metaDropped++; continue }
      meta[key] = val
    }

    // buildEddData reads raw keys, so run it before meta is filtered out of the
    // output — the EDD_KEEP allowlist guarantees those keys survived above.
    const eddData = buildEddData(type, meta)

    const title = text(item, 'title')
    // EDD records are routinely title-less and body-less — a payment is all
    // meta. Never let the emptiness heuristics discard one.
    const hasData = isEdd || title.trim() || content.trim() || Object.keys(meta).length > 0
    if (!hasData) { skipped.empty++; continue }
    if (!isEdd && !opts.includeEmptyContent && !content.trim()) { skipped.emptyContent++; continue }

    const entry = {
      title,
      link: text(item, 'link'),
      pubDate: text(item, 'pubDate'),
      status: itemStatus,
      type,
      content,
      wordCount: countWords(content),
      eddData,
    }

    if (opts.includeIds) {
      entry.postId = Number(text(item, 'wp:post_id')) || null
      entry.slug = text(item, 'wp:post_name')
      entry.author = text(item, 'dc:creator')
      entry.postDate = text(item, 'wp:post_date')
      entry.parent = Number(text(item, 'wp:post_parent')) || null
      entry.menuOrder = Number(text(item, 'wp:menu_order')) || 0
      entry.isSticky = text(item, 'wp:is_sticky') === '1'
    }

    if (opts.includeExcerpt) {
      let excerpt = text(item, 'excerpt:encoded')
      if (excerpt && opts.stripHtml) excerpt = stripHTML(excerpt)
      if (excerpt && opts.cleanWhitespace) excerpt = cleanWhitespace(excerpt)
      entry.excerpt = excerpt
    }

    if (opts.includeComments) {
      const comments = []
      for (const c of item.getElementsByTagName('wp:comment')) {
        if (text(c, 'wp:comment_approved') !== '1') continue
        let body = text(c, 'wp:comment_content')
        if (opts.stripHtml) body = stripHTML(body)
        if (opts.cleanWhitespace) body = cleanWhitespace(body)
        if (!body.trim()) continue
        comments.push({
          author: text(c, 'wp:comment_author'),
          date: text(c, 'wp:comment_date'),
          content: body,
        })
      }
      entry.comments = comments
    }

    if (opts.includeMetadata) {
      entry.taxonomies = taxonomies
      // Backwards-compatible aliases for the two core taxonomies.
      entry.categories = taxonomies['category'] ?? []
      entry.tags = taxonomies['post_tag'] ?? []
      entry.meta = meta
    } else {
      entry.taxonomies = {}
      entry.categories = []
      entry.tags = []
    }

    results.push(entry)
  }

  return {
    items: results,
    detectedTypes: [...detected].sort(),
    skipped: { ...skipped, metaDropped },
    totalItems: items.length,
  }
}

// ─── Output formats ───────────────────────────────────────────────────────────

// TOON only beats JSON when rows are uniform — its win comes from writing the
// field names once in a header instead of on every object. Handing it the raw
// items does the opposite: mixed post types with nested `meta`/`taxonomies` and
// a null-or-object `eddData` are non-uniform, so it falls back to list form and
// ends up LARGER than JSON.
//
// So project the items into flat, primitive-only rows grouped by post type.
// One group per type means one clean table each. Nested values are joined into
// single cells; this is a lossy view aimed at LLM prompts, not a round-trip
// format — use the JSON output when you need exact structure back.
const JOIN = ' | '

// A meta key only earns its own column if most rows actually have it.
// WordPress sites routinely carry hundreds of one-off keys; promoting those
// would produce a mostly-null table far bigger than the JSON it replaces.
const COLUMN_DENSITY = 0.5

function flattenForToon(post, domains, metaKeys, eddKeys) {
  const row = {
    title: post.title,
    status: post.status,
    wordCount: post.wordCount,
  }
  if (post.slug !== undefined) row.slug = post.slug
  if (post.postId !== undefined) row.postId = post.postId
  if (post.author !== undefined) row.author = post.author
  if (post.postDate !== undefined) row.postDate = post.postDate
  row.link = post.link
  if (post.excerpt !== undefined) row.excerpt = post.excerpt

  // `eddData.other` is a bag of unmapped EDD keys — flatten it to one cell so
  // the row stays primitive-only, but never drop it.
  for (const key of eddKeys) {
    const val = post.eddData?.[key] ?? null
    row[key] = val && typeof val === 'object'
      ? Object.entries(val).map(([k, v]) => `${k}=${v}`).join(JOIN)
      : val
  }
  for (const domain of domains) row[domain] = (post.taxonomies?.[domain] ?? []).join(JOIN)

  // Dense keys get columns; everything else collapses into one overflow cell.
  for (const key of metaKeys) row[`meta.${key}`] = post.meta?.[key] ?? null
  if (post.meta) {
    row.metaOther = Object.entries(post.meta)
      .filter(([k]) => !metaKeys.has(k))
      .map(([k, v]) => `${k}=${v}`)
      .join(JOIN)
  }

  if (post.comments) row.comments = post.comments.map((c) => `${c.author}: ${c.content}`).join(JOIN)
  row.content = post.content
  return row
}

/**
 * Group parsed items by post type and flatten each group into uniform rows so
 * the TOON encoder can use its tabular form.
 * @returns {object} `{ [postType]: row[] }`
 */
export function toToonPayload(posts) {
  const groups = new Map()
  for (const p of posts) {
    if (!groups.has(p.type)) groups.set(p.type, [])
    groups.get(p.type).push(p)
  }

  const payload = {}
  for (const [type, group] of groups) {
    // Column set is the union across the group, so every row has every key.
    const domains = new Set()
    const eddKeys = new Set()
    const metaCounts = new Map()
    for (const p of group) {
      for (const d of Object.keys(p.taxonomies ?? {})) domains.add(d)
      for (const k of Object.keys(p.eddData ?? {})) eddKeys.add(k)
      for (const k of Object.keys(p.meta ?? {})) metaCounts.set(k, (metaCounts.get(k) ?? 0) + 1)
    }
    // Strictly greater: a key in exactly half the rows would still cost a
    // half-empty column, so it belongs in the overflow cell instead.
    const threshold = group.length * COLUMN_DENSITY
    const metaKeys = new Set(
      [...metaCounts].filter(([, count]) => count > threshold).map(([k]) => k)
    )
    payload[type] = group.map((p) => flattenForToon(p, domains, metaKeys, eddKeys))
  }
  return payload
}

export function toMarkdown(posts) {
  return posts
    .map((p) => {
      const lines = [`# ${p.title}`, '', `**URL:** ${p.link}`,
        `**Status:** ${p.status}  |  **Type:** ${p.type}`, `**Published:** ${p.pubDate}`]
      if (p.eddData) {
        const edd = Object.entries(p.eddData)
          .filter(([, v]) => v !== null)
          .flatMap(([k, v]) => (v && typeof v === 'object'
            ? Object.entries(v).map(([ok, ov]) => `**${ok}:** ${ov}`)
            : [`**${k}:** ${v}`]))
        if (edd.length) lines.push('', ...edd)
      }
      if (p.excerpt) lines.push('', `> ${p.excerpt}`)
      if (p.content) lines.push('', p.content)
      lines.push('', '---')
      return lines.join('\n')
    })
    .join('\n\n')
}
