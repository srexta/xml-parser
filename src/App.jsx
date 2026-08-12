import { useState, useRef, useCallback, useMemo } from 'react'
import styles from './App.module.css'
import { encodeToon } from './toon.js'
import { DEFAULT_OPTIONS, EDD_TYPES, parseWxr, toMarkdown, toToonPayload } from './wxr.js'
import { HINTS } from './hints.js'

// Rendering the full output of a large export freezes the tab, so the on-screen
// text is capped. Downloads and clipboard always use the complete data.
const PREVIEW_ITEM_LIMIT = 100
const TEXT_DISPLAY_LIMIT = 300_000

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatBox({ number, label }) {
  return (
    <div className={styles.statBox}>
      <div className={styles.statNumber}>{number.toLocaleString()}</div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  )
}

// Hover or keyboard-focus to reveal. Sits outside the <label> so clicking it
// cannot toggle the checkbox it describes.
function Hint({ text, align = 'left' }) {
  return (
    <span
      className={styles.hint}
      tabIndex={0}
      role="button"
      aria-label={text}
      onClick={(e) => e.preventDefault()}
    >
      <span aria-hidden="true">?</span>
      <span className={`${styles.hintBubble} ${align === 'right' ? styles.hintBubble_right : ''}`}>
        {text}
      </span>
    </span>
  )
}

function Checkbox({ id, label, hint, checked, onChange, align }) {
  return (
    <div className={styles.checkboxItem}>
      <input
        type="checkbox"
        id={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className={styles.checkbox}
      />
      <label className={styles.checkboxLabel} htmlFor={id}>{label}</label>
      {hint && <Hint text={hint} align={align} />}
    </div>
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
          <span className={styles.eddMetaVal}>
            {String(val).substring(0, 120)}{String(val).length > 120 ? '…' : ''}
          </span>
        </div>
      ))}
    </div>
  )
}

function PreviewTab({ posts }) {
  if (!posts.length) return <p className={styles.empty}>No posts to preview.</p>
  const shown = posts.slice(0, PREVIEW_ITEM_LIMIT)
  return (
    <div>
      {posts.length > shown.length && (
        <p className={styles.truncNote}>
          Showing the first {PREVIEW_ITEM_LIMIT.toLocaleString()} of {posts.length.toLocaleString()} items.
          Downloads include everything.
        </p>
      )}
      {shown.map((post, i) => (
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

function TextTab({ text, className }) {
  const truncated = text.length > TEXT_DISPLAY_LIMIT
  return (
    <>
      {truncated && (
        <p className={styles.truncNote}>
          Preview truncated to {(TEXT_DISPLAY_LIMIT / 1000).toLocaleString()}k of{' '}
          {text.length.toLocaleString()} characters. Downloads include everything.
        </p>
      )}
      <pre className={className}>{truncated ? text.slice(0, TEXT_DISPLAY_LIMIT) : text}</pre>
    </>
  )
}

// ─── Main App ─────────────────────────────────────────────────────────────────

const TABS = ['preview', 'json', 'toon', 'markdown']
const TAB_LABELS = { preview: 'Preview', json: 'JSON', toon: 'TOON', markdown: 'Markdown' }

// [optionKey, label] — the key is also the checkbox id and the HINTS lookup.
// Ticking anything on the left adds it to the output; ticking anything on the
// right takes it away. Every key here must exist in DEFAULT_OPTIONS.
const INCLUDE_OPTIONS = [
  ['includeIds', 'IDs, slug, author, dates'],
  ['includeExcerpt', 'Excerpts'],
  ['includeMetadata', 'Taxonomies & custom fields'],
  ['includeComments', 'Approved comments'],
  ['includeAttachments', 'Attachments (media library)'],
  ['includeRevisions', 'Revisions'],
  ['includeEmptyContent', 'Items with no content'],
]

const EXCLUDE_OPTIONS = [
  ['stripHtml', 'HTML tags, scripts & styles'],
  ['removeShortcodes', 'Shortcodes'],
  ['cleanWhitespace', 'Extra whitespace'],
  ['stripDataUris', 'Base64 images'],
  ['dropBuilderMeta', 'Page-builder meta'],
  ['dropSeoMeta', 'SEO plugin meta'],
  ['dropInternalMeta', 'WordPress internal meta'],
  ['dropSerializedMeta', 'Serialized PHP meta'],
  ['dropNoiseTypes', 'Menus, templates & editor scaffolding'],
]

const SKIP_LABELS = {
  attachment: 'attachments',
  revision: 'revisions',
  noiseType: 'menus / templates / editor scaffolding',
  status: 'filtered by status',
  type: 'filtered by type',
  empty: 'no title, content or meta',
  emptyContent: 'empty content',
}

function downloadBlob(text, filename, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function App() {
  const fileInputRef = useRef(null)
  const [fileName, setFileName] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [status, setStatus] = useState(null)
  const [parsedData, setParsedData] = useState([])
  const [detectedTypes, setDetectedTypes] = useState([])
  const [skipReport, setSkipReport] = useState(null)
  const [activeTab, setActiveTab] = useState('preview')
  const [isParsing, setIsParsing] = useState(false)

  const [opts, setOpts] = useState(DEFAULT_OPTIONS)
  const [postStatus, setPostStatus] = useState('')
  const [postType, setPostType] = useState('')

  const hasFile = !!fileName
  const hasResults = parsedData.length > 0

  // ── Stats ──
  const totalWords = parsedData.reduce((s, p) => s + p.wordCount, 0)
  const uniqueTypes = new Set(parsedData.map((p) => p.type))
  const allTaxonomyTerms = new Set(
    parsedData.flatMap((p) => (p.taxonomies ? Object.values(p.taxonomies).flat() : []))
  )

  // Serialising 9MB of JSON is slow enough to notice, so only build the format
  // the user is actually looking at, and only when the data changes.
  const jsonText = useMemo(
    () => (activeTab === 'json' ? JSON.stringify(parsedData, null, 2) : ''),
    [parsedData, activeTab]
  )
  const toonText = useMemo(
    () => (activeTab === 'toon' ? encodeToon(toToonPayload(parsedData)) : ''),
    [parsedData, activeTab]
  )
  const markdownText = useMemo(
    () => (activeTab === 'markdown' ? toMarkdown(parsedData) : ''),
    [parsedData, activeTab]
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
    if (file) {
      setFileName(file.name)
      fileInputRef.current._file = file
    }
  }, [])

  function handleFileChange(e) {
    const file = e.target.files[0]
    if (file) {
      setFileName(file.name)
      fileInputRef.current._file = null
    }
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
        const xmlDoc = new DOMParser().parseFromString(e.target.result, 'text/xml')

        // Only block if truly unrecoverable — EDD CDATA can trigger a false parsererror.
        const hasParseError = xmlDoc.getElementsByTagName('parsererror').length > 0
        const hasChannel = xmlDoc.getElementsByTagName('channel').length > 0
        if (hasParseError && !hasChannel) {
          setStatus({ message: 'Invalid XML file. Please upload a valid WordPress export.', type: 'error' })
          setIsParsing(false)
          return
        }

        const { items, detectedTypes: found, skipped, totalItems } = parseWxr(xmlDoc, {
          ...opts,
          postStatus,
          postType,
        })

        setDetectedTypes(found)
        setParsedData(items)
        setSkipReport({ ...skipped, totalItems, kept: items.length })
        setActiveTab('preview')
        setStatus({
          message: `Parsed ${items.length.toLocaleString()} of ${totalItems.toLocaleString()} items across ${found.length} post type${found.length !== 1 ? 's' : ''}.`,
          type: 'success',
        })
      } catch (err) {
        setStatus({ message: `Error: ${err.message}`, type: 'error' })
      } finally {
        setIsParsing(false)
      }
    }
    reader.onerror = () => {
      setStatus({ message: 'Could not read the file.', type: 'error' })
      setIsParsing(false)
    }
    reader.readAsText(file)
  }

  const dateStamp = () => new Date().toISOString().split('T')[0]

  function downloadJSON() {
    downloadBlob(JSON.stringify(parsedData, null, 2), `wordpress-content-${dateStamp()}.json`, 'application/json')
  }

  function downloadTOON() {
    downloadBlob(encodeToon(toToonPayload(parsedData)), `wordpress-content-${dateStamp()}.toon`, 'text/plain')
  }

  function copyActive() {
    const text =
      activeTab === 'toon' ? encodeToon(toToonPayload(parsedData))
      : activeTab === 'markdown' ? toMarkdown(parsedData)
      : JSON.stringify(parsedData, null, 2)
    navigator.clipboard.writeText(text).then(
      () => setStatus({ message: `${TAB_LABELS[activeTab] === 'Preview' ? 'JSON' : TAB_LABELS[activeTab]} copied to clipboard.`, type: 'success' }),
      () => setStatus({ message: 'Clipboard copy was blocked by the browser.', type: 'error' })
    )
  }

  function setOpt(key, val) {
    setOpts((prev) => ({ ...prev, [key]: val }))
  }

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <h1 className={styles.title}>WordPress XML Extractor</h1>
        <p className={styles.subtitle}>
          Strip WordPress XML exports and prepare clean content for LLMs — supports all post types,
          EDD products, orders &amp; licenses
        </p>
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

      {/* Include on the left, exclude on the right */}
      <div className={styles.optionColumns}>
        <section className={`${styles.section} ${styles.section_include}`}>
          <div className={styles.sectionTitle}>
            <span className={styles.sectionMark} aria-hidden="true">+</span> Include
          </div>
          <p className={styles.sectionNote}>Tick to add these to the output.</p>
          <div className={styles.checkboxList}>
            {INCLUDE_OPTIONS.map(([key, label]) => (
              <Checkbox
                key={key}
                id={key}
                label={label}
                hint={HINTS[key]}
                checked={opts[key]}
                onChange={(v) => setOpt(key, v)}
              />
            ))}
          </div>
        </section>

        <section className={`${styles.section} ${styles.section_exclude}`}>
          <div className={styles.sectionTitle}>
            <span className={styles.sectionMark} aria-hidden="true">−</span> Exclude
          </div>
          <p className={styles.sectionNote}>Tick to strip these out.</p>
          <div className={styles.checkboxList}>
            {EXCLUDE_OPTIONS.map(([key, label]) => (
              <Checkbox
                key={key}
                id={key}
                label={label}
                hint={HINTS[key]}
                checked={opts[key]}
                onChange={(v) => setOpt(key, v)}
                align="right"
              />
            ))}
          </div>
        </section>
      </div>

      {/* Filters */}
      <div className={styles.filters}>
        <div className={styles.filterGroup}>
          <label className={styles.label} htmlFor="postStatus">
            Post Status <Hint text={HINTS.postStatus} />
          </label>
          <select id="postStatus" className={styles.select} value={postStatus} onChange={(e) => setPostStatus(e.target.value)}>
            <option value="">All</option>
            <option value="publish">Published</option>
            <option value="draft">Drafts</option>
            <option value="pending">Pending</option>
          </select>
        </div>
        <div className={styles.filterGroup}>
          <label className={styles.label} htmlFor="postType">
            Post Type <Hint text={HINTS.postType} align="right" />
          </label>
          <select id="postType" className={styles.select} value={postType} onChange={(e) => setPostType(e.target.value)}>
            <option value="">All Types</option>
            {detectedTypes.length > 0
              ? detectedTypes.map((t) => <option key={t} value={t}>{t}</option>)
              : (
                <>
                  <option value="post">post</option>
                  <option value="page">page</option>
                </>
              )}
          </select>
        </div>
      </div>

      {/* Actions */}
      <div className={styles.actions}>
        <button className={`${styles.btn} ${styles.btn_primary}`} onClick={parseXML} disabled={isParsing || !hasFile}>
          {isParsing ? <span className={styles.spinner} /> : null}
          {isParsing ? 'Parsing…' : 'Parse XML'}
        </button>
        <button className={`${styles.btn} ${styles.btn_secondary}`} onClick={downloadJSON} disabled={!hasResults}>
          Download JSON
        </button>
        <button className={`${styles.btn} ${styles.btn_secondary}`} onClick={downloadTOON} disabled={!hasResults}>
          Download TOON
        </button>
        <button className={`${styles.btn} ${styles.btn_ghost}`} onClick={copyActive} disabled={!hasResults}>
          Copy
        </button>
      </div>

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

      {/* Where the dropped items went — answers "did it lose my data?" */}
      {skipReport && skipReport.totalItems > skipReport.kept && (
        <div className={styles.skipReport}>
          <div className={styles.sectionTitle}>
            Skipped {(skipReport.totalItems - skipReport.kept).toLocaleString()} of{' '}
            {skipReport.totalItems.toLocaleString()} items
          </div>
          <ul className={styles.skipList}>
            {Object.entries(SKIP_LABELS).map(([key, label]) =>
              skipReport[key] > 0 ? (
                <li key={key}>
                  <strong>{skipReport[key].toLocaleString()}</strong> {label}
                </li>
              ) : null
            )}
            {skipReport.metaDropped > 0 && (
              <li><strong>{skipReport.metaDropped.toLocaleString()}</strong> meta fields dropped as noise</li>
            )}
          </ul>
        </div>
      )}

      {/* Output */}
      {hasResults && (
        <div className={styles.output}>
          <div className={styles.tabs}>
            {TABS.map((tab) => (
              <button
                key={tab}
                className={`${styles.tabBtn} ${activeTab === tab ? styles.tabBtn_active : ''}`}
                onClick={() => setActiveTab(tab)}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>

          {HINTS[activeTab] && <p className={styles.tabHint}>{HINTS[activeTab]}</p>}

          <div className={styles.tabPanel}>
            {activeTab === 'preview' && <PreviewTab posts={parsedData} />}
            {activeTab === 'json' && <TextTab text={jsonText} className={styles.jsonOutput} />}
            {activeTab === 'toon' && <TextTab text={toonText} className={styles.jsonOutput} />}
            {activeTab === 'markdown' && <TextTab text={markdownText} className={styles.markdownOutput} />}
          </div>
        </div>
      )}
    </div>
  )
}
