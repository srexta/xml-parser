// TOON (Token-Oriented Object Notation) encoder.
// Spec: https://github.com/toon-format/spec
//
// Pure — no DOM access — so it can be unit-tested in Node.
//
// Implemented: scalars, inline primitive arrays, tabular arrays (including one
// level of nested-uniform field folding), list-form fallback for non-uniform
// arrays, and indentation-based objects. Not implemented: keyed tabular form
// (`[N:]`) and non-comma delimiters — neither helps this app's data shape.

const INDENT = '  '
const NUMERIC = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/
const UNQUOTED_KEY = /^[A-Za-z_][A-Za-z0-9_.]*$/
const STRUCTURAL = /["\\:[\]{}]/
const CONTROL = /[\u0000-\u001F]/

function escapeString(str) {
  let out = ''
  for (const ch of str) {
    const code = ch.codePointAt(0)
    if (ch === '\\') out += '\\\\'
    else if (ch === '"') out += '\\"'
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (code <= 0x1f) out += '\\u' + code.toString(16).padStart(4, '0')
    else out += ch
  }
  return out
}

// Spec §7.2 — quote when the bare form would be ambiguous with a literal,
// a number, or the surrounding syntax. Leading `-`/`#` are quoted too so a
// value can never be mistaken for a list marker or a comment line.
function valueNeedsQuoting(str, delim) {
  if (str === '') return true
  if (str !== str.trim()) return true
  if (str === 'true' || str === 'false' || str === 'null') return true
  if (NUMERIC.test(str)) return true
  if (str.includes(delim)) return true
  if (str.startsWith('-') || str.startsWith('#')) return true
  return STRUCTURAL.test(str) || CONTROL.test(str)
}

function formatKey(key) {
  return UNQUOTED_KEY.test(key) ? key : `"${escapeString(key)}"`
}

function formatScalar(value, delim) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null'
  const str = String(value)
  return valueNeedsQuoting(str, delim) ? `"${escapeString(str)}"` : str
}

const isPrimitive = (v) => v === null || v === undefined || typeof v !== 'object'
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// Decide whether an array of objects can use the tabular form (spec §9.3):
// identical key sets, and every column is either all-primitive or all
// non-empty objects sharing one all-primitive key set.
// Returns [{ key, sub }] or null.
function tabularPlan(rows) {
  if (!rows.length || !rows.every(isPlainObject)) return null
  const keys = Object.keys(rows[0])
  if (!keys.length) return null
  for (const row of rows) {
    const rowKeys = Object.keys(row)
    if (rowKeys.length !== keys.length) return null
    if (!keys.every((k) => Object.prototype.hasOwnProperty.call(row, k))) return null
  }

  const plan = []
  for (const key of keys) {
    const column = rows.map((r) => r[key])
    if (column.every(isPrimitive)) {
      plan.push({ key, sub: null })
      continue
    }
    if (column.every((v) => isPlainObject(v) && Object.keys(v).length > 0)) {
      const subKeys = Object.keys(column[0])
      const uniform = column.every((v) => {
        const vKeys = Object.keys(v)
        return (
          vKeys.length === subKeys.length &&
          subKeys.every((s) => Object.prototype.hasOwnProperty.call(v, s) && isPrimitive(v[s]))
        )
      })
      if (uniform) {
        plan.push({ key, sub: subKeys })
        continue
      }
    }
    return null
  }
  return plan
}

function headerFields(plan) {
  return plan
    .map(({ key, sub }) => (sub ? `${formatKey(key)}{${sub.map(formatKey).join(',')}}` : formatKey(key)))
    .join(',')
}

function tabularRow(row, plan, delim) {
  const cells = []
  for (const { key, sub } of plan) {
    if (sub) for (const s of sub) cells.push(formatScalar(row[key][s], delim))
    else cells.push(formatScalar(row[key], delim))
  }
  return cells.join(delim)
}

// Emits lines for `value` under an optional `key` at `depth`.
// `prefix` carries the "- " list marker for the first line of a list item.
function emit(lines, key, value, depth, delim, prefix = '') {
  const pad = INDENT.repeat(depth) + prefix
  const label = key === null ? '' : formatKey(key)

  if (isPrimitive(value)) {
    lines.push(key === null ? `${pad}${formatScalar(value, delim)}` : `${pad}${label}: ${formatScalar(value, delim)}`)
    return
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      lines.push(`${pad}${label}[0]:`)
      return
    }
    if (value.every(isPrimitive)) {
      const inline = value.map((v) => formatScalar(v, delim)).join(delim)
      lines.push(`${pad}${label}[${value.length}]: ${inline}`)
      return
    }
    const plan = tabularPlan(value)
    if (plan) {
      lines.push(`${pad}${label}[${value.length}]{${headerFields(plan)}}:`)
      for (const row of value) lines.push(`${INDENT.repeat(depth + 1)}${tabularRow(row, plan, delim)}`)
      return
    }
    // Non-uniform: list form, one `- ` per element.
    lines.push(`${pad}${label}[${value.length}]:`)
    for (const item of value) emitListItem(lines, item, depth + 1, delim)
    return
  }

  // Object
  const entries = Object.entries(value)
  lines.push(`${pad}${label}:`)
  for (const [k, v] of entries) emit(lines, k, v, depth + 1, delim)
}

function emitListItem(lines, item, depth, delim) {
  if (isPrimitive(item) || Array.isArray(item)) {
    emit(lines, null, item, depth, delim, '- ')
    return
  }
  const entries = Object.entries(item)
  if (!entries.length) {
    lines.push(`${INDENT.repeat(depth)}-`)
    return
  }
  // First field shares the `- ` line; the rest align one level in.
  const [firstKey, firstVal] = entries[0]
  emit(lines, firstKey, firstVal, depth, delim, '- ')
  for (const [k, v] of entries.slice(1)) emit(lines, k, v, depth + 1, delim)
}

/**
 * Encode a JS value as TOON.
 * @param {*} value
 * @param {{ rootKey?: string, delimiter?: string }} [options]
 *   rootKey — name for a root-level array (default `items`). Pass null for the
 *   keyless root form the spec also allows.
 * @returns {string}
 */
export function encodeToon(value, options = {}) {
  const { rootKey = 'items', delimiter = ',' } = options
  const lines = []

  if (Array.isArray(value) || isPrimitive(value)) {
    emit(lines, rootKey, value, 0, delimiter)
  } else {
    // Root object: emit its fields at depth 0 rather than nesting under a key.
    for (const [k, v] of Object.entries(value)) emit(lines, k, v, 0, delimiter)
  }
  return lines.join('\n')
}
