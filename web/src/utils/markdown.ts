/**
 * 轻量、安全的 Markdown → HTML 渲染器（零外部依赖，先对整段文本做 HTML 实体转义防 XSS）：
 * 支持标题（# ~ ###）、无序/有序列表、段落、换行、行内代码（`code`）、加粗（**text**）、斜体（*text*）。
 */
function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderInline(escaped: string): string {
  return escaped
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
}

export function renderMarkdown(source: string): string {
  if (!source) return ''
  const normalized = source.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')

  const blocks: string[] = []
  let listType: 'ul' | 'ol' | null = null
  let listItems: string[] = []
  let paraLines: string[] = []

  const flushPara = () => {
    if (!paraLines.length) return
    blocks.push(`<p>${paraLines.join('<br />')}</p>`)
    paraLines = []
  }

  const flushList = () => {
    if (!listType || !listItems.length) return
    blocks.push(`<${listType}>${listItems.map((li) => `<li>${li}</li>`).join('')}</${listType}>`)
    listType = null
    listItems = []
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      flushPara()
      flushList()
      continue
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (headingMatch) {
      flushPara()
      flushList()
      const level = Math.min(headingMatch[1].length + 2, 5)
      blocks.push(`<h${level} class="md-h">${renderInline(escapeHtml(headingMatch[2]))}</h${level}>`)
      continue
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/)
    if (ulMatch) {
      flushPara()
      if (listType !== 'ul') {
        flushList()
        listType = 'ul'
      }
      listItems.push(renderInline(escapeHtml(ulMatch[1])))
      continue
    }

    const olMatch = trimmed.match(/^\d+[.、)]\s+(.+)$/)
    if (olMatch) {
      flushPara()
      if (listType !== 'ol') {
        flushList()
        listType = 'ol'
      }
      listItems.push(renderInline(escapeHtml(olMatch[1])))
      continue
    }

    flushList()
    paraLines.push(renderInline(escapeHtml(trimmed)))
  }

  flushPara()
  flushList()
  return blocks.join('')
}
