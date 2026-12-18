import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppSettings, ChatMessage, ChatTurn } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { historyFromMessages, titleFromPrompt } from '@shared/workspace'
import type { WorkspaceController } from '@renderer/workspace/useWorkspace'

export interface ActiveStream {
  requestId: string
  threadId: string
  messageId: string
  model: string
}

export interface ChatController {
  activeStream: ActiveStream | null
  send: (text: string) => void
  stop: () => void
}

/**
 * Sends a user message to the selected local model and streams the reply into
 * the active thread. Only one reply runs at a time.
 */
export function useChat(settings: AppSettings, workspace: WorkspaceController): ChatController {
  const { activeThreadId, threads } = workspace.state
  const { startThread, appendMessages, updateMessage } = workspace

  const [activeStream, setActiveStream] = useState<ActiveStream | null>(null)
  const activeStreamRef = useRef<ActiveStream | null>(null)

  const setStream = useCallback((stream: ActiveStream | null) => {
    activeStreamRef.current = stream
    setActiveStream(stream)
  }, [])

  useEffect(() => {
    return window.cometflow.chat.onEvent((event) => {
      const stream = activeStreamRef.current
      if (!stream || event.requestId !== stream.requestId) return

      if (event.type === 'delta') {
        updateMessage(stream.threadId, stream.messageId, (message) => ({
          ...message,
          content: message.content + event.content
        }))
        return
      }

      if (event.type === 'done') {
        updateMessage(stream.threadId, stream.messageId, (message) => ({
          ...message,
          status: event.reason === 'stopped' ? 'stopped' : 'done',
          error: null
        }))
        setStream(null)
        return
      }

      updateMessage(stream.threadId, stream.messageId, (message) => ({
        ...message,
        status: 'error',
        error: event.message
      }))
      setStream(null)
    })
  }, [updateMessage, setStream])

  const send = useCallback(
    (text: string) => {
      const content = text.trim()
      const model = settings.selectedModel
      if (content.length === 0 || !model || activeStreamRef.current) return

      let history: ChatMessage[] = []
      let threadId: string
      const now = Date.now()

      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content,
        createdAt: now,
        model: null,
        status: 'done',
        error: null
      }

      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        model,
        status: 'streaming',
        error: null
      }

      if (activeThreadId) {
        const thread = threads.find((item) => item.id === activeThreadId)
        if (!thread) return

        history = thread.messages
        appendMessages(thread.id, [userMessage, assistantMessage])
        threadId = thread.id
      } else {
        threadId = startThread({
          title: titleFromPrompt(content),
          messages: [userMessage, assistantMessage]
        })
      }

      const turns: ChatTurn[] = [...historyFromMessages(history), { role: 'user', content }]
      const requestId = crypto.randomUUID()

      setStream({ requestId, threadId, messageId: assistantMessage.id, model })

      void window.cometflow.chat
        .start({ requestId, model, messages: turns })
        .catch((caught: unknown) => {
          // Ignore late failures if the stream already finished with an event.
          if (activeStreamRef.current?.requestId !== requestId) return

          updateMessage(threadId, assistantMessage.id, (message) => ({
            ...message,
            status: 'error',
            error: userMessageFromError(caught)
          }))
          setStream(null)
        })
    },
    [
      settings.selectedModel,
      activeThreadId,
      threads,
      appendMessages,
      startThread,
      updateMessage,
      setStream
    ]
  )

  const stop = useCallback(() => {
    const stream = activeStreamRef.current
    if (!stream) return
    void window.cometflow.chat.cancel(stream.requestId).catch(() => undefined)
  }, [])

  return { activeStream, send, stop }
}
