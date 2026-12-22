import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppSettings, ChatMessage, ChatTurn } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { historyFromMessages, titleFromPrompt } from '@shared/workspace'
import {
  compressChatHistory,
  getContextWindow,
  isSensitiveContextPath,
  parseContextMentions,
  promptFits,
  rankRelevantFiles,
  trimContextFiles,
  stripContextMentions
} from '@shared/ai-coding'
import type { WorkspaceController } from '@renderer/workspace/useWorkspace'
import { cancelActiveStream } from './stream-cleanup'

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
  const sendingRef = useRef(false)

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

  // Leaving the chat view stops any reply that is still running in the main process.
  // The cleanup is a small pure helper so it can be tested without a DOM.
  useEffect(() => {
    return () => {
      cancelActiveStream(activeStreamRef, (requestId) => window.cometflow.chat.cancel(requestId))
    }
  }, [])

  const send = useCallback(
    async (text: string) => {
      const content = text.trim()
      const model = settings.selectedModel
      if (content.length === 0 || !model || activeStreamRef.current || sendingRef.current) return
      sendingRef.current = true
      try {

      const mentions = parseContextMentions(content)
      const contextParts: string[] = []
      for (const mention of mentions) {
        if (mention.type === 'file' && mention.value) {
          if (isSensitiveContextPath(mention.value)) continue
          try {
            const file = await window.cometflow.project.readFile(mention.value)
            contextParts.push(`File ${mention.value}:\n${file.content.slice(0, 20000)}`)
          } catch {
            // Ignore unreadable files.
          }
        } else if (mention.type === 'folder' && mention.value) {
          if (isSensitiveContextPath(mention.value)) continue
          try {
            const result = await window.cometflow.project.searchFiles(false)
            const folder = mention.value.replace(/\\/g, '/').replace(/\/$/, '')
            const files = result.files.filter((path) => path === folder || path.startsWith(`${folder}/`))
            const loaded = await Promise.all(
              files.slice(0, 100).map(async (path) => {
                if (isSensitiveContextPath(path)) return null
                try {
                  const file = await window.cometflow.project.readFile(path)
                  return { path, content: file.content }
                } catch {
                  return null
                }
              })
            )
            const valid = loaded.filter((item): item is { path: string; content: string } => item !== null)
            const trimmed = trimContextFiles(valid, 40000)
            for (const file of trimmed.included) {
              contextParts.push(`File ${file.path}:\n${file.content.slice(0, 12000)}`)
            }
            contextParts.push(`Folder ${folder}: ${files.length} files, ${trimmed.included.length} included.`)
          } catch {
            // Ignore folder errors.
          }
        } else if (mention.type === 'selection') {
          const selection = ((window as unknown) as { __cometflowEditorSelection?: { path: string | null; text: string; startLine: number; endLine: number } }).__cometflowEditorSelection
          if (selection?.text) {
            contextParts.push(
              `Selection in ${selection.path ?? 'editor'} lines ${selection.startLine}-${selection.endLine}:\n${selection.text.slice(0, 20000)}`
            )
          }
        } else if (mention.type === 'terminal') {
          const lines = Number(mention.value || 50)
          const output = ((window as unknown) as { __cometflowTerminalOutput?: string }).__cometflowTerminalOutput ?? ''
          const tail = output.split('\n').slice(-Math.max(1, lines)).join('\n')
          if (tail.trim()) contextParts.push(`Terminal output (last ${lines} lines):\n${tail}`)
        }
      }

      let messageContent = stripContextMentions(content)
      if (contextParts.length > 0) {
        messageContent = `${messageContent}\n\nIncluded context:\n${contextParts.join('\n\n')}`
      }

      if (settings.aiAutoContext) {
        try {
          let candidatePaths: string[] = []
          try {
            candidatePaths = await window.cometflow.codebase.search(messageContent)
          } catch {
            candidatePaths = []
          }
          if (candidatePaths.length === 0) {
            const result = await window.cometflow.project.searchFiles(false)
            candidatePaths = result.files.slice(0, 50)
          }
          const result = { files: candidatePaths }
          const candidates = result.files.slice(0, 12)
          const loaded = await Promise.all(
            candidates.map(async (path) => {
              if (isSensitiveContextPath(path)) return null
              try {
                const file = await window.cometflow.project.readFile(path)
                return { path, content: file.content }
              } catch {
                return null
              }
            })
          )
          const files = loaded.filter((item): item is { path: string; content: string } => item !== null)
          const ranked = rankRelevantFiles(messageContent, files, 3)
          for (const path of ranked) {
            const file = files.find((item) => item.path === path)
            if (file) contextParts.push(`File ${file.path}:\n${file.content.slice(0, 12000)}`)
          }
          if (ranked.length > 0) {
            messageContent = `${messageContent}\n\nAutomatically included context:\n${ranked
              .map((path) => {
                const file = files.find((item) => item.path === path)
                return file ? `File ${file.path}:\n${file.content.slice(0, 12000)}` : ''
              })
              .filter(Boolean)
              .join('\n\n')}`
          }
        } catch {
          // Ignore retrieval failures.
        }
      }

      if (!promptFits(model, messageContent)) {
        return
      }

      let history: ChatMessage[] = []
      let threadId: string
      const now = Date.now()

      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: messageContent,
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

      const previousTurns = historyFromMessages(history)
      const compressed = settings.chatCompression
        ? compressChatHistory(previousTurns, Math.floor(getContextWindow(model) * 0.6))
        : { messages: previousTurns, compressed: false }
      const turns: ChatTurn[] = [...compressed.messages, { role: 'user', content: messageContent }]
      if (compressed.compressed) {
        // Mark compression in the assistant message? Keep simple.
      }      const requestId = crypto.randomUUID()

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
      } finally {
        sendingRef.current = false
      }
    },
    [
      settings.selectedModel,
      activeThreadId,
      threads,
      appendMessages,
      startThread,
      updateMessage,
      settings.aiAutoContext,
      settings.chatCompression,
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
