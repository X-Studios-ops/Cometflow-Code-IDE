import { useEffect, useRef } from 'react'
import type { ChatThread } from '@shared/contracts'
import type { ApplyCodeHandler } from './MarkdownContent'
import { MessageItem } from './MessageItem'
import './chat.css'

/**
 * Shows the messages of one conversation. It stays pinned to the bottom
 * while a reply streams, unless the user scrolls up to read.
 */
export function ChatView({ thread, onApplyCode }: { thread: ChatThread; onApplyCode?: ApplyCodeHandler }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const atBottomRef = useRef(true)
  const lastUserMessageIdRef = useRef<string | null>(null)

  const lastMessage = thread.messages[thread.messages.length - 1]
  const lastUserMessage = thread.messages.findLast((message) => message.role === 'user')
  const messageCount = thread.messages.length
  const lastContentLength = lastMessage?.content.length ?? 0

  useEffect(() => {
    const scroller = rootRef.current?.parentElement
    if (!scroller) return

    const handleScroll = (): void => {
      atBottomRef.current =
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 96
    }

    scroller.addEventListener('scroll', handleScroll, { passive: true })
    return () => scroller.removeEventListener('scroll', handleScroll)
  }, [])

  // If the window or composer changes height while the view is pinned to the
  // latest reply, keep that reply in view.
  useEffect(() => {
    const scroller = rootRef.current?.parentElement
    if (!scroller) return

    const observer = new ResizeObserver(() => {
      if (atBottomRef.current) scroller.scrollTop = scroller.scrollHeight
    })
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const scroller = rootRef.current?.parentElement
    if (!scroller) return

    // A new message from the user always brings the view back to the latest reply.
    if (lastUserMessage && lastUserMessage.id !== lastUserMessageIdRef.current) {
      lastUserMessageIdRef.current = lastUserMessage.id
      atBottomRef.current = true
    }
    if (!atBottomRef.current) return

    scroller.scrollTop = scroller.scrollHeight
  }, [thread.id, messageCount, lastContentLength, lastMessage?.status, lastUserMessage])

  return (
    <div className="chat" ref={rootRef}>
      <div className="chat__inner">
        {thread.messages.map((message) => (
          <MessageItem key={message.id} message={message} onApplyCode={onApplyCode} />
        ))}
      </div>
    </div>
  )
}
