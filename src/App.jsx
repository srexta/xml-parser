import { useState, useRef, useCallback } from 'react'
import styles from './App.module.css'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function stripHTML(html) {
  const div = document.createElement('div')
  div.innerHTML = html
  return div.textContent || div.innerText || ''
}

function removeShortcodes(text) {
  return text.replace(/\[\/?[a-z]+[^\]]*\]/gi, '')
}

function cleanWhitespace(text) {
  return text.trim().replace(/\s+/g, ' ')
}

function countWords(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

// Build EDD-specific structured data from raw postmeta
function buildEddData(type, meta) {
  if (type === 'download') {
    return {
      price: meta['_edd_price'] ?? meta['edd_price'] ?? null,
      sku: meta['_edd_sku'] ?? null,
      downloadLimit: meta['_edd_download_limit'] ?? null,
      productNotes: meta['_edd_product_notes'] ?? null,
      files: meta['_edd_product_files'] ?? null,
    }
  }
  if (type === 'edd_payment') {
    return {
      total: meta['_edd_payment_total'] ?? null,
      gateway: meta['_edd_payment_gateway'] ?? null,
      userEmail: meta['_edd_payment_user_email'] ?? null,
      transactionId: meta['_edd_payment_transaction_id'] ?? null,
      paymentStatus: meta['_edd_payment_status'] ?? null,
      customerId: meta['_edd_payment_customer_id'] ?? null,
      paymentMeta: meta['_edd_payment_meta'] ?? null,
    }
  }
  if (type === 'edd_license') {
    return {
      licenseKey: meta['_edd_license_key'] ?? null,
      status: meta['_edd_license_status'] ?? null,
      expiration: meta['_edd_license_expiration'] ?? null,
      downloadId: meta['_edd_license_download_id'] ?? null,
      paymentId: meta['_edd_license_payment_id'] ?? null,
    }
  }
  return null
}

const EDD_TYPES = new Set(['download', 'edd_payment', 'edd_license', 'edd_log'])

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatBox({ number, label }) {
  return (
    <div className={styles.statBox}>
      <div className={styles.statNumber}>{number.toLocaleString()}</div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  )
}

function Checkbox({ id, label, checked, onChange }) {
  return (
    <label className={styles.checkboxItem} htmlFor={id}>
      <input
        type="checkbox"
        id={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className={styles.checkbox}
      />
      <span className={styles.checkboxLabel}>{label}</span>
    </label>
  )
}

function StatusAlert({ status }) {
  if (!status) return null
  return (
    <div className={`${styles.status} ${styles[`status_${status.type}`]}`}>
      {status.type === 'info' && <span className={styles.spinner} />}
      {status.message}
    </div>
  )
}

function TypeBadge({ type }) {
  const map = {
    post:        { label: 'Post',     cls: styles.badge_post },
    page:        { label: 'Page',     cls: styles.badge_page },
    download:    { label: 'Product',  cls: styles.badge_download },
    edd_payment: { label: 'Order',    cls: styles.badge_payment },
    edd_license: { label: 'License',  cls: styles.badge_license },
    edd_log:     { label: 'Log',      cls: styles.badge_log },
  }
  const { label, cls } = map[type] ?? { label: type, cls: styles.badge_default }
  return <span className={`${styles.badge} ${cls}`}>{label}</span>
}

function EddFields({ eddData }) {
  if (!eddData) return null
  const fields = Object.entries(eddData).filter(([, v]) => v !== null && v !== '')
  if (!fields.length) return null
  return (
    <div className={styles.eddMeta}>
      {fields.map(([key, val]) => (
        <div key={key} className={styles.eddMetaRow}>
          <span className={styles.eddMetaKey}>{key}</span>
          <span className={styles.eddMetaVal}>{String(val).substring(0, 120)}{String(val).length > 120 ? '…' : ''}</span>
        </div>
      ))}
    </div>
  )
}

function PreviewTab({ posts }) {
  if (!posts.length) return <p className={styles.empty}>No posts to preview.</p>
  return (
    <div>
      {posts.map((post, i) => (
        <div key={i} className={`${styles.postItem} ${EDD_TYPES.has(post.type) ? styles.postItem_edd : ''}`}>
          <div className={styles.postTitleRow}>
            <TypeBadge type={post.type} />
            <span className={styles.postTitle}>{post.title || '(Untitled)'}</span>
          </div>
          <div className={styles.postMeta}>
            <span><strong>Status:</strong> {post.status}</span>
            {post.wordCount > 0 && (
              <>
                <span className={styles.dot}>·</span>
                <span><strong>Words:</strong> {post.wordCount.toLocaleString()}</span>
              </>
            )}
            {post.taxonomies && Object.entries(post.taxonomies).map(([domain, terms]) =>
              terms.length > 0 ? (
                <span key={domain}>
                  <span className={styles.dot}>·</span>
                  <strong>{domain}:</strong> {terms.join(', ')}
                </span>
              ) : null
            )}
          </div>
          {post.eddData && <EddFields eddData={post.eddData} />}
          {post.content && (
            <div className={styles.postContent}>
              {post.content.substring(0, 240)}{post.content.length > 240 ? '…' : ''}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function JsonTab({ posts }) {
  return (
    <pre className={styles.jsonOutput}>
      {JSON.stringify(posts, null, 2)}
    </pre>
  )
}

function MarkdownTab({ posts }) {
  const md = posts.map(p => {
    const lines = [
      `# ${p.title}`,
      '',
      `**URL:** ${p.link}`,
      `**Status:** ${p.status}  |  **Type:** ${p.type}`,
      `**Published:** ${p.pubDate}`,
    ]
    if (p.eddData) {
      const eddLines = Object.entries(p.eddData)
        .filter(([, v]) => v !== null)
        .map(([k, v]) => `**${k}:** ${v}`)
      if (eddLines.length) lines.push('', ...eddLines)
    }
    if (p.content) lines.push('', p.content)
    lines.push('', '---')
    return lines.join('\n')
  }).join('\n\n')

  return <div className={styles.markdownOutput}>{md}</div>
}

// ─── Main App ─────────────────────────────────────────────────────────────────

const TABS = ['preview', 'json', 'markdown']
const TAB_LABELS = { preview: 'Preview', json: 'JSON Output', markdown: 'Markdown' }

export default function App() {
  const fileInputRef = useRef(null)
  const [fileName, setFileName] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [status, setStatus] = useState(null)
  const [parsedData, setParsedData] = useState([])
  const [detectedTypes, setDetectedTypes] = useState([])
  const [activeTab, setActiveTab] = useState('preview')
  const [isParsing, setIsParsing] = useState(false)

  // Options
  const [opts, setOpts] = useState({
    stripHtml: true,
    removeShortcodes: true,
    cleanWhitespace: true,
    includeMetadata: true,
    includeAttachments: false,  // excluded by default
  })

  // Filters
  const [postStatus, setPostStatus] = useState('')
  const [postType, setPostType] = useState('')

  const hasFile = !!fileName
  const hasResults = parsedData.length > 0

  // ── Stats ──
  const totalWords = parsedData.reduce((s, p) => s + p.wordCount, 0)
  const uniqueTypes = new Set(parsedData.map(p => p.type))
  const allTaxonomyTerms = new Set(
    parsedData.flatMap(p => p.taxonomies ? Object.values(p.taxonomies).flat() : [])
  )

  // ── Drag & drop ──
  const handleDragOver = useCallback((e) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback(() => setIsDragging(false), [])

  const handleDrop = useCallback((e) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) applyFile(file)
  }, [])

  function applyFile(file) {
    setFileName(file.name)
    fileInputRef.current._file = file
  }

  function handleFileChange(e) {
    const file = e.target.files[0]
    if (file) setFileName(file.name)
  }

  // ── Parse ──
  function parseXML() {
    const file = fileInputRef.current?._file || fileInputRef.current?.files[0]
    if (!file) {
      setStatus({ message: 'Please select an XML file.', type: 'error' })
      return
    }

    setIsParsing(true)
    setStatus({ message: 'Parsing XML…', type: 'info' })

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const xmlContent = e.target.result
        const parser = new DOMParser()
        const xmlDoc = parser.parseFromString(xmlContent, 'text/xml')

        // Only block if truly unrecoverable — EDD CDATA can trigger false parsererror
        const hasParseError = xmlDoc.getElementsByTagName('parsererror').length > 0
        const hasChannel = xmlDoc.getElementsByTagName('channel').length > 0
        if (hasParseError && !hasChannel) {
          setStatus({ message: 'Invalid XML file. Please upload a valid WordPress export.', type: 'error' })
          setIsParsing(false)
          return
        }

        const results = []
        const items = xmlDoc.getElementsByTagName('item')

        // Auto-detect all post types present in the XML
        const foundTypes = new Set()
        for (const item of items) {
          const t = item.getElementsByTagName('wp:post_type')[0]?.textContent
          if (t) foundTypes.add(t)
        }
        setDetectedTypes([...foundTypes].sort())

        for (const item of items) {
          const title = item.getElementsByTagName('title')[0]?.textContent || ''
          const link = item.getElementsByTagName('link')[0]?.textContent || ''
          const pubDate = item.getElementsByTagName('pubDate')[0]?.textContent || ''
          const itemStatus = item.getElementsByTagName('wp:status')[0]?.textContent || 'publish'
          const type = item.getElementsByTagName('wp:post_type')[0]?.textContent || 'post'
          let content = item.getElementsByTagName('content:encoded')[0]?.textContent || ''

          // Skip attachments unless explicitly included
          if (type === 'attachment' && !opts.includeAttachments) continue

          if (postStatus && itemStatus !== postStatus) continue
          if (postType && type !== postType) continue

          if (opts.stripHtml) content = stripHTML(content)
          if (opts.removeShortcodes) content = removeShortcodes(content)
          if (opts.cleanWhitespace) content = cleanWhitespace(content)

          // Extract all taxonomies grouped by domain attribute
          const taxonomies = {}
          for (const c of Array.from(item.getElementsByTagName('category'))) {
            const domain = c.getAttribute('domain') || 'category'
            if (!taxonomies[domain]) taxonomies[domain] = []
            const term = c.textContent.trim()
            if (term) taxonomies[domain].push(term)
          }

          // Extract all wp:postmeta key/value pairs
          const meta = {}
          for (const m of Array.from(item.getElementsByTagName('wp:postmeta'))) {
            const key = m.getElementsByTagName('wp:meta_key')[0]?.textContent
            const val = m.getElementsByTagName('wp:meta_value')[0]?.textContent
            if (key) meta[key] = val ?? ''
          }

          // Require at least a title, some content, or postmeta to be worth keeping
          const hasData = title.trim() || content.trim() || Object.keys(meta).length > 0
          if (!hasData) continue

          const eddData = buildEddData(type, meta)

          const entry = {
            title,
            link,
            pubDate,
            status: itemStatus,
            type,
            content,
            wordCount: countWords(content),
            eddData,
          }

          if (opts.includeMetadata) {
            entry.taxonomies = taxonomies
            // Backwards-compatible aliases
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

        setParsedData(results)
        setActiveTab('preview')
        setStatus({ message: `Successfully parsed ${results.length} item${results.length !== 1 ? 's' : ''} across ${foundTypes.size} post type${foundTypes.size !== 1 ? 's' : ''}.`, type: 'success' })
      } catch (err) {
        setStatus({ message: `Error: ${err.message}`, type: 'error' })
      } finally {
        setIsParsing(false)
      }
    }
    reader.readAsText(file)
  }

  // ── Download ──
  function downloadJSON() {
    const blob = new Blob([JSON.stringify(parsedData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `wordpress-content-${new Date().toISOString().split('T')[0]}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  // ── Copy ──
  function copyToClipboard() {
    navigator.clipboard.writeText(JSON.stringify(parsedData, null, 2)).then(() => {
      setStatus({ message: 'JSON copied to clipboard!', type: 'success' })
    })
  }

  function setOpt(key, val) {
    setOpts(prev => ({ ...prev, [key]: val }))
  }

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <h1 className={styles.title}>WordPress XML Extractor</h1>
        <p className={styles.subtitle}>Strip WordPress XML exports and prepare clean content for LLMs — supports all post types, EDD products, orders &amp; licenses</p>
      </div>

      {/* Upload */}
      <div
        className={`${styles.uploadZone} ${isDragging ? styles.uploadZone_dragging : ''} ${hasFile ? styles.uploadZone_active : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xml"
          className={styles.fileInput}
          onChange={handleFileChange}
        />
        <div className={styles.uploadIcon}>
          {hasFile ? (
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M21 12c0 4.97-4.03 9-9 9s-9-4.03-9-9 4.03-9 9-9 9 4.03 9 9z"/>
            </svg>
          ) : (
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" strokeLinecap="round" strokeLinejoin="round"/>
              <polyline points="17 8 12 3 7 8" strokeLinecap="round" strokeLinejoin="round"/>
              <line x1="12" y1="3" x2="12" y2="15" strokeLinecap="round"/>
            </svg>
          )}
        </div>
        <div className={styles.uploadText}>
          {hasFile ? fileName : 'Drop your WordPress XML export here'}
        </div>
        <div className={styles.uploadHint}>
          {hasFile ? 'Click to change file' : 'or click to browse — accepts .xml files'}
        </div>
      </div>

      {/* Options */}
      <section className={styles.section}>
        <div className={styles.sectionTitle}>Extraction Options</div>
        <div className={styles.checkboxGrid}>
          <Checkbox id="stripHtml" label="Strip HTML tags" checked={opts.stripHtml} onChange={v => setOpt('stripHtml', v)} />
          <Checkbox id="removeShortcodes" label="Remove shortcodes" checked={opts.removeShortcodes} onChange={v => setOpt('removeShortcodes', v)} />
          <Checkbox id="cleanWhitespace" label="Clean whitespace" checked={opts.cleanWhitespace} onChange={v => setOpt('cleanWhitespace', v)} />
          <Checkbox id="includeMetadata" label="Include metadata" checked={opts.includeMetadata} onChange={v => setOpt('includeMetadata', v)} />
          <Checkbox id="includeAttachments" label="Include attachments" checked={opts.includeAttachments} onChange={v => setOpt('includeAttachments', v)} />
        </div>
      </section>

      {/* Filters */}
      <div className={styles.filters}>
        <div className={styles.filterGroup}>
          <label className={styles.label} htmlFor="postStatus">Post Status</label>
          <select id="postStatus" className={styles.select} value={postStatus} onChange={e => setPostStatus(e.target.value)}>
            <option value="">All</option>
            <option value="publish">Published</option>
            <option value="draft">Drafts</option>
            <option value="pending">Pending</option>
          </select>
        </div>
        <div className={styles.filterGroup}>
          <label className={styles.label} htmlFor="postType">Post Type</label>
          <select id="postType" className={styles.select} value={postType} onChange={e => setPostType(e.target.value)}>
            <option value="">All Types</option>
            {detectedTypes.length > 0
              ? detectedTypes.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))
              : (
                <>
                  <option value="post">post</option>
                  <option value="page">page</option>
                </>
              )
            }
          </select>
        </div>
      </div>

      {/* Actions */}
      <div className={styles.actions}>
        <button
          className={`${styles.btn} ${styles.btn_primary}`}
          onClick={parseXML}
          disabled={isParsing || !hasFile}
        >
          {isParsing ? <span className={styles.spinner} /> : null}
          {isParsing ? 'Parsing…' : 'Parse XML'}
        </button>
        <button
          className={`${styles.btn} ${styles.btn_secondary}`}
          onClick={downloadJSON}
          disabled={!hasResults}
        >
          Download JSON
        </button>
        <button
          className={`${styles.btn} ${styles.btn_ghost}`}
          onClick={copyToClipboard}
          disabled={!hasResults}
        >
          Copy to Clipboard
        </button>
      </div>

      {/* Status */}
      <StatusAlert status={status} />

      {/* Stats */}
      {hasResults && (
        <div className={styles.statsGrid}>
          <StatBox number={parsedData.length} label="Items Extracted" />
          <StatBox number={totalWords} label="Total Words" />
          <StatBox number={uniqueTypes.size} label="Post Types" />
          <StatBox number={allTaxonomyTerms.size} label="Taxonomy Terms" />
        </div>
      )}

      {/* Output */}
      {hasResults && (
        <div className={styles.output}>
          <div className={styles.tabs}>
            {TABS.map(tab => (
              <button
                key={tab}
                className={`${styles.tabBtn} ${activeTab === tab ? styles.tabBtn_active : ''}`}
                onClick={() => setActiveTab(tab)}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>

          <div className={styles.tabPanel}>
            {activeTab === 'preview' && <PreviewTab posts={parsedData} />}
            {activeTab === 'json' && <JsonTab posts={parsedData} />}
            {activeTab === 'markdown' && <MarkdownTab posts={parsedData} />}
          </div>
        </div>
      )}
    </div>
  )
}
