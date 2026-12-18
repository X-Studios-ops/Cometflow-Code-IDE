import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChatMessage, ChatThread, WorkspaceState } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { createEmptyWorkspace } from '@shared/workspace'

const SAVE_DEBOUNCE_MS = 350

export type MessageUpdater = (message: ChatMessage) => ChatMessage

export interface WorkspaceController {
  ready: boolean
  state: WorkspaceState
  activeThread: ChatThread | null
  /** Load or save failure, shown as a toast by the app shell. */
  error: string | null
  selectThread: (id: string) => void
  startNewChat: () => void
  startThread: (input: { title: string; messages: ChatMessage[] }) => string
  appendMessages: (threadId: string, messages: ChatMessage[]) => void
  updateMessage: (threadId: string, messageId: string, updater: MessageUpdater) => void
  deleteThread: (id: string) => void
}

/**
 * Owns the list of local chat threads. Every change is saved to workspace.json
 * after a short pause, so streaming a reply does not hammer the disk.
 */
export function useWorkspace(): WorkspaceController {
  const [state, setState] = useState<WorkspaceState>(createEmptyWorkspace)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadedRef = useRef(false)

  const commit = useCallback((updater: (previous: WorkspaceState) => WorkspaceState) => {
    setState(updater)
  }, [])

  useEffect(() => {
    let cancelled = false

    const load = async (): Promise<void> => {
      try {
        const loaded = await window.cometflow.workspace.load()
        if (cancelled) return
        loadedRef.current = true
        setState(loaded)
      } catch (caught) {
        if (cancelled) return
        setError(userMessageFromError(caught))
      } finally {
        if (!cancelled) setReady(true)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!ready || !loadedRef.current) return

    const snapshot = state
    const timer = window.setTimeout(() => {
      window.cometflow.workspace
        .save(snapshot)
        .then(() => setError(null))
        .catch((caught: unknown) => setError(userMessageFromError(caught)))
    }, SAVE_DEBOUNCE_MS)

    return () => window.clearTimeout(timer)
  }, [state, ready])

  const selectThread = useCallback(
    (id: string) => {
      commit((previous) =>
        previous.threads.some((thread) => thread.id === id)
          ? { ...previous, activeThreadId: id }
          : previous
      )
    },
    [commit]
  )

  const startNewChat = useCallback(() => {
    commit((previous) =>
      previous.activeThreadId === null ? previous : { ...previous, activeThreadId: null }
    )
  }, [commit])

  const startThread = useCallback(
    (input: { title: string; messages: ChatMessage[] }): string => {
      const id = crypto.randomUUID()
      const now = Date.now()
      const lastMessageTime = input.messages[input.messages.length - 1]?.createdAt ?? now
      const thread: ChatThread = {
        id,
        title: input.title,
        createdAt: now,
        updatedAt: Math.max(now, lastMessageTime),
        messages: input.messages
      }

      commit((previous) => ({
        activeThreadId: id,
        threads: [thread, ...previous.threads]
      }))

      return id
    },
    [commit]
  )

  const appendMessages = useCallback(
    (threadId: string, messages: ChatMessage[]) => {
      commit((previous) => {
        let changed = false

        const threads = previous.threads.map((thread) => {
          if (thread.id !== threadId) return thread
          changed = true

          const lastMessageTime = messages[messages.length - 1]?.createdAt ?? Date.now()
          return {
            ...thread,
            messages: [...thread.messages, ...messages],
            updatedAt: Math.max(Date.now(), thread.updatedAt, lastMessageTime)
          }
        })

        return changed ? { ...previous, threads } : previous
      })
    },
    [commit]
  )

  const updateMessage = useCallback(
    (threadId: string, messageId: string, updater: MessageUpdater) => {
      commit((previous) => {
        let threadChanged = false

        const threads = previous.threads.map((thread) => {
          if (thread.id !== threadId) return thread

          let messageChanged = false
          const messages = thread.messages.map((message) => {
            if (message.id !== messageId) return message
            const next = updater(message)
            if (next === message) return message
            messageChanged = true
            return next
          })

          if (!messageChanged) return thread

          threadChanged = true
          return { ...thread, messages, updatedAt: Math.max(Date.now(), thread.updatedAt) }
        })

        return threadChanged ? { ...previous, threads } : previous
      })
    },
    [commit]
  )

  const deleteThread = useCallback(
    (id: string) => {
      commit((previous) => {
        const index = previous.threads.findIndex((thread) => thread.id === id)
        if (index === -1) return previous

        const threads = previous.threads.filter((thread) => thread.id !== id)
        let activeThreadId = previous.activeThreadId

        if (activeThreadId === id) {
          activeThreadId = threads[Math.min(index, threads.length - 1)]?.id ?? null
        }

        return { activeThreadId, threads }
      })
    },
    [commit]
  )

  const activeThread = useMemo(
    () => state.threads.find((thread) => thread.id === state.activeThreadId) ?? null,
    [state]
  )

  return {
    ready,
    state,
    activeThread,
    error,
    selectThread,
    startNewChat,
    startThread,
    appendMessages,
    updateMessage,
    deleteThread
  }
}
