import { useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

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

  return (
    <div className="markdown-preview" ref={ref}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code: ({ className, children }) => {
            if (typeof className === 'string' && className.includes('language-mermaid')) {
              const text = Array.isArray(children) ? children.join('') : String(children ?? '')
              return <div className="mermaid">{text}</div>
            }
            return <code className={className}>{children}</code>
          }
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
