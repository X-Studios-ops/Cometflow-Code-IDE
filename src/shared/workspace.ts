import type { ChatMessage, ChatThread, ChatTurn, MessageStatus, WorkspaceState } from './contracts'

const MAX_THREADS = 200
const MAX_MESSAGES_PER_THREAD = 1_000
const MAX_MESSAGE_LENGTH = 400_000
const MAX_TITLE_LENGTH = 80
const TITLE_LIMIT = 48

export function createEmptyWorkspace(): WorkspaceState {
  return { activeThreadId: null, threads: [] }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function boundedString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  return value.slice(0, maxLength)
}

function sanitizeStatus(value: unknown, role: ChatMessage['role']): MessageStatus {
  if (value === 'done' || value === 'stopped' || value === 'error' || value === 'streaming') {
    // A stream cannot continue after the app restarts.
    if (value === 'streaming') return 'stopped'
    if (role === 'user') return 'done'
    return value
  }
  return 'done'
}

function sanitizeMessage(input: unknown, fallbackTime: number): ChatMessage | null {
  if (!isRecord(input)) return null

  const id = boundedString(input.id, 100)
  const role = input.role === 'user' || input.role === 'assistant' ? input.role : null
  if (!id || !role) return null

  const content = boundedString(input.content, MAX_MESSAGE_LENGTH) ?? ''
  const status = sanitizeStatus(input.status, role)
  const error = boundedString(input.error, 2_000)
  const createdAt =
    typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : fallbackTime

  return {
    id,
    role,
    content,
    createdAt,
    model: role === 'assistant' ? boundedString(input.model, 200) : null,
    status,
    error: status === 'error' ? error : null
  }
}

function sanitizeThread(input: unknown, fallbackTime: number): ChatThread | null {
  if (!isRecord(input)) return null

  const id = boundedString(input.id, 100)
  if (!id) return null

  const rawMessages = Array.isArray(input.messages) ? input.messages : []
  const messages = rawMessages
    .slice(-MAX_MESSAGES_PER_THREAD)
    .map((message) => sanitizeMessage(message, fallbackTime))
    .filter((message): message is ChatMessage => message !== null)

  if (messages.length === 0) return null

  const firstPrompt = messages.find((message) => message.role === 'user')?.content ?? ''
  const title =
    (boundedString(input.title, MAX_TITLE_LENGTH)?.trim() || titleFromPrompt(firstPrompt)).slice(
      0,
      MAX_TITLE_LENGTH
    )

  const createdAt =
    typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : fallbackTime
  const lastMessageTime = messages[messages.length - 1]?.createdAt ?? createdAt
  const updatedAt =
    typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt)
      ? Math.max(input.updatedAt, lastMessageTime)
      : lastMessageTime

  return { id, title, createdAt, updatedAt, messages }
}

/** Turns unknown input (a renderer payload or workspace.json) into valid state. */
export function sanitizeWorkspace(input: unknown): WorkspaceState {
  if (!isRecord(input)) return createEmptyWorkspace()

  const now = Date.now()
  const rawThreads = Array.isArray(input.threads) ? input.threads : []
  const threads = rawThreads
    .slice(0, MAX_THREADS)
    .map((thread) => sanitizeThread(thread, now))
    .filter((thread): thread is ChatThread => thread !== null)

  const requestedActiveId = typeof input.activeThreadId === 'string' ? input.activeThreadId : null
  let activeThreadId: string | null

  if ('activeThreadId' in input && input.activeThreadId === null) {
    // Null means the user is on the empty "New chat" screen. Keep it that way.
    activeThreadId = null
  } else if (requestedActiveId && threads.some((thread) => thread.id === requestedActiveId)) {
    activeThreadId = requestedActiveId
  } else {
    activeThreadId = threads[0]?.id ?? null
  }

  return { activeThreadId, threads }
}

/** Builds a short thread title from the first prompt. */
export function titleFromPrompt(prompt: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim()
  if (clean.length === 0) return 'New chat'
  if (clean.length <= TITLE_LIMIT) return clean
  return `${clean.slice(0, TITLE_LIMIT - 1).trimEnd()}…`
}

/**
 * Converts saved messages into the turns sent to a model. Empty replies and
 * failed replies are skipped so they do not pollute the next request.
 */
export function historyFromMessages(messages: ChatMessage[]): ChatTurn[] {
  const turns: ChatTurn[] = []
  for (const message of messages) {
    if (message.content.trim().length === 0) continue
    if (message.role !== 'user' && message.status === 'error') continue
    const previous = turns[turns.length - 1]
    // Keep the role order alternating so every provider keeps the full history
    // when the user switches models after a failed or stopped reply.
    if (previous && previous.role === message.role) {
      previous.content = `${previous.content}\n\n${message.content}`
      continue
    }
    turns.push({ role: message.role, content: message.content })
  }
  return turns
}
