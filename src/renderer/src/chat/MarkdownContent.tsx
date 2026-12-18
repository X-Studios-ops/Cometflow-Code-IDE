import {
  Children,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { Check, Copy } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'

function nodeToText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeToText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeToText(node.props.children)
  return ''
}

/** A fenced code block with a language label and a real copy button. */
function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    []
  )

  const firstChild = Children.toArray(children)[0]
  const codeElement = isValidElement<{ className?: string; children?: ReactNode }>(firstChild)
    ? firstChild
    : null
  const className = codeElement?.props.className ?? ''
  const language = /language-([\w+#.-]+)/.exec(className)?.[1]?.toLowerCase() ?? ''
  const codeText = nodeToText(codeElement?.props.children)

  const copy = async (): Promise<void> => {
    try {
      await window.cometflow.clipboard.writeText(codeText.replace(/\n$/, ''))
      setCopied(true)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => setCopied(false), 1_600)
    } catch {
      // Leave the code selected for a manual copy if the clipboard fails.
    }
  }

  return (
    <div className="code-block">
      <div className="code-block__bar">
        <span className="code-block__language">{language || 'code'}</span>
        <button
          type="button"
          className="code-block__copy"
          onClick={() => void copy()}
          aria-label="Copy code"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  )
}

function MarkdownLink({ href, children }: { href?: string; children?: ReactNode }) {
  return (
    <a
      href={href}
      title={href}
      onClick={(event) => {
        event.preventDefault()
        if (href) void window.cometflow.app.openExternal(href).catch(() => undefined)
      }}
    >
      {children}
    </a>
  )
}

/** Renders assistant replies as Markdown. Raw HTML is never enabled. */
export function MarkdownContent({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeHighlight]}
      components={{ pre: CodeBlock, a: MarkdownLink }}
    >
      {content}
    </ReactMarkdown>
  )
}
