import {
  Children,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { Check, Copy, FileInput } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { parseCodeFenceTarget } from '@shared/code-apply'

export interface ApplyCodeRequest {
  path: string
  content: string
  language: string | null
}

export type ApplyCodeHandler = (request: ApplyCodeRequest) => void

/** The parts of a hast node we read: the code child's `data.meta` holds the fence info string. */
interface HastNodeLike {
  children?: HastNodeLike[]
  data?: { meta?: string | null }
}

function fenceMeta(node: unknown): string {
  const root = node as HastNodeLike | undefined
  const meta = root?.children?.[0]?.data?.meta
  return typeof meta === 'string' ? meta : ''
}

function nodeToText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeToText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeToText(node.props.children)
  return ''
}

interface PreBlockProps {
  children?: ReactNode
  node?: unknown
  onApplyCode?: ApplyCodeHandler
}

/** A fenced code block with a language label, a real copy button, and Apply to file when the fence names a file. */
function CodeBlock({ children, node, onApplyCode }: PreBlockProps) {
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

  const target = parseCodeFenceTarget(fenceMeta(node))
  const applyPath = target.path
  const canApply = applyPath !== null && onApplyCode !== undefined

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
        <span className="code-block__language">
          {language || 'code'}
          {applyPath && <span className="code-block__path" title={applyPath}>{applyPath}</span>}
        </span>
        <div className="code-block__actions">
          {canApply && (
            <button
              type="button"
              className="code-block__apply"
              onClick={() => onApplyCode({ path: applyPath, content: codeText, language: target.language ?? (language || null) })}
              aria-label={`Apply code to ${applyPath}`}
              title={`Preview the changes and apply this code to ${applyPath}`}
            >
              <FileInput size={13} aria-hidden="true" />
              <span>Apply to file</span>
            </button>
          )}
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
export function MarkdownContent({ content, onApplyCode }: { content: string; onApplyCode?: ApplyCodeHandler }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeHighlight]}
      components={{
        pre: (props) => <CodeBlock node={props.node} onApplyCode={onApplyCode}>{props.children}</CodeBlock>,
        a: MarkdownLink
      }}
    >
      {content}
    </ReactMarkdown>
  )
}
