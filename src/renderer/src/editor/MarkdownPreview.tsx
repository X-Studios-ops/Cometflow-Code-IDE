import { useEffect, useRef } from 'react'
import { sanitizeMarkdownHtml } from '@shared/markdown'

export function MarkdownPreview({ content }: { content: string; rootPath?: string | null }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const blocks = ref.current?.querySelectorAll('.mermaid') ?? []
    if (blocks.length === 0) return
    void import('mermaid').then((mod) => {
      mod.default.initialize({ startOnLoad: false })
      for (const block of blocks) {
        const source = block.textContent ?? ''
        mod.default.render(`mermaid-${Math.random()}`, source).then(({ svg }) => {
          block.innerHTML = svg
        }).catch(() => {
          block.textContent = 'Invalid mermaid diagram.'
        })
      }
    })
  }, [content])

  const html = sanitizeMarkdownHtml(content.replace(/```mermaid\n([\s\S]*?)```/g, '<div class="mermaid">$1</div>').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br />'))
  // Note: sanitiser already ran; keep simple.
  return <div className="markdown-preview" ref={ref} dangerouslySetInnerHTML={{ __html: html }} />
}