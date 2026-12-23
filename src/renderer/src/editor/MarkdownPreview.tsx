import { useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export function stripRawHtmlFromMarkdown(markdown: string): string {
  const parts = markdown.split(/(```[\s\S]*?```)/g)
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return part
      return part
        .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
        .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, '')
        .replace(/<[^>]+>/g, '')
    })
    .join('')
}

export interface MarkdownPreviewProps {
  content: string
  rootPath?: string | null
  openLinksExternally?: boolean
}

export function MarkdownPreview({ content, openLinksExternally = false }: MarkdownPreviewProps) {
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
        skipHtml
        components={{
          a: ({ href, children, ...rest }) => {
            const safeHref = typeof href === 'string' ? href : ''
            if (openLinksExternally) {
              return (
                <a
                  href={safeHref}
                  onClick={(event) => {
                    event.preventDefault()
                    if (safeHref) void window.cometflow?.app?.openExternal?.(safeHref)
                  }}
                  {...rest}
                >
                  {children}
                </a>
              )
            }
            return <a href={safeHref} {...rest}>{children}</a>
          },
          img: ({ src }) => {
            const value = typeof src === 'string' ? src : ''
            // Keep the preview local and offline: never fetch remote images.
            if (!value || /^(https?:)?\/\//i.test(value) || /^(data|file|blob):/i.test(value)) {
              return null
            }
            return <img src={value} alt="" />
          },
          code: ({ className, children }) => {
            if (typeof className === 'string' && className.includes('language-mermaid')) {
              const text = Array.isArray(children) ? children.join('') : String(children ?? '')
              return <div className="mermaid">{text}</div>
            }
            return <code className={className}>{children}</code>
          }
        }}
      >
        {stripRawHtmlFromMarkdown(content)}
      </ReactMarkdown>
    </div>
  )
}
