const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'span', 'strong', 'em', 'b', 'i', 'code', 'pre',
  'ul', 'ol', 'li', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'a', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'del', 'ins', 'sup', 'sub', 'mark'
])

const BLOCKED_WITH_CONTENT = ['script', 'iframe', 'object', 'style', 'noscript', 'template', 'svg', 'math', 'form', 'embed']
const BLOCKED_VOID = ['link', 'meta', 'base', 'embed']

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_match, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);?/g, (_match, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
}

function stripControlAndSpace(value: string): string {
  let out = ''
  for (const ch of value) {
    const code = ch.charCodeAt(0)
    if (code <= 0x20 || (code >= 0x7f && code <= 0x9f)) continue
    out += ch
  }
  return out
}

function normalizeUrl(value: string): string {
  return stripControlAndSpace(decodeEntities(value)).toLowerCase()
}

/** True when a URL is safe to put in a link or open externally. Blocks script, data and local schemes. */
export function isSafeUrl(value: string): boolean {
  const url = normalizeUrl(value)
  if (url === '') return false
  return !/^(?:javascript|vbscript|data|file|blob):/.test(url)
}

function stripBlockedElements(html: string): string {
  let out = html
  for (const tag of BLOCKED_WITH_CONTENT) {
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '')
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>`, 'gi'), '')
    out = out.replace(new RegExp(`<\\/${tag}\\s*>`, 'gi'), '')
  }
  for (const tag of BLOCKED_VOID) {
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>`, 'gi'), '')
  }
  return out
}

function sanitizeTag(tag: string): string {
  const match = /^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(tag)
  if (!match) return ''
  const closing = match[1] === '/'
  const name = (match[2] ?? '').toLowerCase()
  if (!ALLOWED_TAGS.has(name)) return ''
  if (closing) return `</${name}>`

  const inner = tag
    .replace(/^<\s*[a-zA-Z][a-zA-Z0-9-]*/, '')
    .replace(/\/?>$/, '')
  const kept: string[] = []
  const attrRe = /\s+([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g
  let attr: RegExpExecArray | null
  while ((attr = attrRe.exec(inner)) !== null) {
    const attrName = (attr[1] ?? '').toLowerCase()
    const value = attr[2] ?? attr[3] ?? attr[4] ?? ''
    if (attrName.startsWith('on')) continue
    if (attrName === 'class') {
      const cls = value.trim()
      if (name === 'div' && cls === 'mermaid') kept.push('class="mermaid"')
      else if (name === 'code' && /^language-[\w+#.-]+$/.test(cls)) kept.push(`class="${cls}"`)
      continue
    }
    if (attrName === 'href' && name === 'a' && isSafeUrl(value)) {
      kept.push(`href="${value.replace(/"/g, '&quot;')}"`)
      continue
    }
    if (attrName === 'title' && name === 'a') {
      kept.push(`title="${value.replace(/"/g, '&quot;')}"`)
    }
  }
  return kept.length > 0 ? `<${name} ${kept.join(' ')}>` : `<${name}>`
}

export function sanitizeMarkdownHtml(html: string): string {
  if (typeof html !== 'string' || html === '') return ''
  const withoutBlocks = stripBlockedElements(html)
  return withoutBlocks.replace(/<\/?\s*[a-zA-Z][^>]*>?/g, (tag) => sanitizeTag(tag))
}
