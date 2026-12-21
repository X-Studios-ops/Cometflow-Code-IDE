import { useMemo } from 'react'
import { sanitizeMarkdownHtml } from '@shared/markdown'

export function MarkdownPreview({ content, rootPath }: { content: string; rootPath: string | null }) {
  const html = useMemo(() => {
    const escaped = content
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
    const withImages = escaped.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, src) => {
      const resolved = src.startsWith('http') ? src : `${rootPath ?? ''}/${src}`.replace(/\/+/g, '/')
      return `<img alt="${alt}" src="${resolved}" />`
    })
    const withHeadings = withImages.replace(/^# (.*)$/gm, '<h1>$1</h1>')
    return sanitizeMarkdownHtml(withHeadings.replace(/\n/g, '<br />'))
  }, [content, rootPath])

  return <div className="markdown-preview" dangerouslySetInnerHTML={{ __html: html }} />
}