import { app, BrowserWindow, clipboard, dialog, ipcMain, type WebContents } from 'electron'
import { IPC, type ChatStreamRequest, type ChatTurn } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { MAX_SAVE_LENGTH } from '@shared/project'
import { openExternalSafe } from '../app-shell/external-links'
import type { ProjectFiles } from '../files/file-service'
import type { ChatContext, ModelManager } from '../model-manager/model-manager'
import type { ProviderMessage } from '../ai-providers/provider'
import type { EditorSessionStore } from '../session/editor-session-store'
import type { SettingsStore } from '../settings/settings-store'
import type { WorkspaceStore } from '../workspace/workspace-store'

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/
const MAX_TURNS = 400
const MAX_TURN_LENGTH = 400_000
const MAX_CLIPBOARD_LENGTH = 5_000_000

interface RegisterIpcOptions {
  settingsStore: SettingsStore
  workspaceStore: WorkspaceStore
  modelManager: ModelManager
  projectFiles: ProjectFiles
  editorSessionStore: EditorSessionStore
}

const MAX_PATH_LENGTH = 4_096
const MAX_NAME_LENGTH = 512

/** Validates one untrusted renderer string argument. */
function readString(raw: unknown, label: string, maxLength: number, allowEmpty = false): string {
  if (typeof raw !== 'string' || raw.length > maxLength || (!allowEmpty && raw.length === 0)) {
    throw new Error(`The ${label} is not valid.`)
  }
  return raw
}

interface ActiveChat {
  controller: AbortController
  senderId: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

/** Validates an untrusted renderer payload before it reaches a provider. */
function parseChatRequest(raw: unknown): ChatStreamRequest {
  if (!isRecord(raw)) throw new Error('The chat request is not valid.')

  const { requestId, model, messages } = raw

  if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new Error('The chat request ID is not valid.')
  }

  if (typeof model !== 'string' || model.trim().length === 0 || model.length > 200) {
    throw new Error('Select a model before sending a message.')
  }

  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_TURNS) {
    throw new Error('The conversation is too long to send.')
  }

  const turns: ChatTurn[] = []
  for (const item of messages) {
    if (!isRecord(item)) throw new Error('The conversation contains an invalid message.')

    const { role, content } = item
    if (role !== 'user' && role !== 'assistant') {
      throw new Error('The conversation contains an invalid message role.')
    }
    if (
      typeof content !== 'string' ||
      content.trim().length === 0 ||
      content.length > MAX_TURN_LENGTH
    ) {
      throw new Error('The conversation contains an empty or oversized message.')
    }

    turns.push({ role, content })
  }

  if (turns[turns.length - 1]?.role !== 'user') {
    throw new Error('The last message must be from you.')
  }

  return { requestId, model: model.trim(), messages: turns }
}

/**
 * Registers every IPC handler. Returns a cleanup function that removes the
 * handlers and stops any chats that are still running.
 */
export function registerIpc({
  settingsStore,
  workspaceStore,
  modelManager,
  projectFiles,
  editorSessionStore
}: RegisterIpcOptions): () => void {
  const activeChats = new Map<string, ActiveChat>()
  const busySenders = new Set<number>()

  const runChat = async (
    sender: WebContents,
    request: ChatStreamRequest,
    entry: ActiveChat,
    context: ChatContext
  ): Promise<void> => {
    const emit = (
      payload:
        | { type: 'delta'; content: string }
        | { type: 'done'; reason: 'complete' | 'stopped' }
        | { type: 'error'; message: string }
    ): void => {
      if (sender.isDestroyed()) return
      sender.send(IPC.chatEvent, { requestId: request.requestId, ...payload })
    }

    const messages: ProviderMessage[] = []
    const systemPrompt = context.settings.systemPrompt.trim()
    if (systemPrompt.length > 0) {
      messages.push({ role: 'system', content: systemPrompt })
    }
    messages.push(...request.messages)

    const abortOnDestroy = (): void => entry.controller.abort()
    sender.once('destroyed', abortOnDestroy)

    try {
      await context.provider.streamChat(
        {
          model: request.model,
          messages,
          temperature: context.settings.temperature
        },
        entry.controller.signal,
        (content) => emit({ type: 'delta', content })
      )
      emit({ type: 'done', reason: entry.controller.signal.aborted ? 'stopped' : 'complete' })
    } catch (error) {
      if (entry.controller.signal.aborted || isAbortError(error)) {
        emit({ type: 'done', reason: 'stopped' })
      } else {
        emit({ type: 'error', message: userMessageFromError(error) })
      }
    } finally {
      if (!sender.isDestroyed()) sender.removeListener('destroyed', abortOnDestroy)
      if (activeChats.get(request.requestId) === entry) {
        activeChats.delete(request.requestId)
      }
    }
  }

  ipcMain.handle(IPC.appInfo, () => ({
    name: 'Cometflow IDE',
    version: app.getVersion(),
    platform: process.platform,
    dataPath: app.getPath('userData')
  }))

  ipcMain.handle(IPC.appOpenExternal, async (_event, raw: unknown) => {
    if (typeof raw !== 'string') throw new Error('Only http and https links can be opened.')
    await openExternalSafe(raw)
  })

  ipcMain.handle(IPC.clipboardWriteText, (_event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > MAX_CLIPBOARD_LENGTH) {
      throw new Error('The text is too large to copy.')
    }
    clipboard.writeText(raw)
  })

  ipcMain.handle(IPC.settingsGet, () => settingsStore.get())
  ipcMain.handle(IPC.settingsSave, (_event, raw: unknown) => settingsStore.save(raw))

  ipcMain.handle(IPC.modelsDetect, () => modelManager.detect())

  ipcMain.handle(IPC.workspaceLoad, () => workspaceStore.load())
  ipcMain.handle(IPC.workspaceSave, (_event, raw: unknown) => workspaceStore.save(raw))

  ipcMain.handle(IPC.chatStart, async (event, raw: unknown) => {
    const request = parseChatRequest(raw)
    const senderId = event.sender.id
    const senderIsBusy =
      busySenders.has(senderId) ||
      Array.from(activeChats.values()).some((chat) => chat.senderId === senderId)

    if (senderIsBusy) {
      throw new Error('A reply is already running. Stop it or wait for it to finish.')
    }

    busySenders.add(senderId)
    try {
      const context = await modelManager.prepareChat()
      if (event.sender.isDestroyed()) {
        throw new Error('The window closed before the reply could start.')
      }

      const entry: ActiveChat = { controller: new AbortController(), senderId }
      activeChats.set(request.requestId, entry)
      void runChat(event.sender, request, entry, context)
      return { accepted: true as const }
    } finally {
      busySenders.delete(senderId)
    }
  })

  ipcMain.handle(IPC.chatCancel, (event, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 100) return

    const chat = activeChats.get(raw)
    if (chat && chat.senderId === event.sender.id) {
      chat.controller.abort()
    }
  })

  /* ------------------------------------------------------------------------ */
  /* Editor: open folder, files, and the saved editor session                  */
  /* ------------------------------------------------------------------------ */

  ipcMain.handle(IPC.projectOpenDialog, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Open a folder',
      buttonLabel: 'Open folder',
      properties: ['openDirectory']
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled) return null

    const selected = result.filePaths[0]
    if (!selected) return null
    return projectFiles.open(selected)
  })

  ipcMain.handle(IPC.projectOpen, (_event, raw: unknown) =>
    projectFiles.open(readString(raw, 'folder path', MAX_PATH_LENGTH))
  )

  ipcMain.handle(IPC.projectClose, () => {
    projectFiles.close()
  })

  ipcMain.handle(IPC.projectList, (_event, rawPath: unknown, rawIncludeIgnored: unknown) =>
    projectFiles.list(
      readString(rawPath, 'folder path', MAX_PATH_LENGTH, true),
      rawIncludeIgnored === true
    )
  )

  ipcMain.handle(IPC.projectReadFile, (_event, rawPath: unknown) =>
    projectFiles.readFile(readString(rawPath, 'file path', MAX_PATH_LENGTH))
  )

  ipcMain.handle(IPC.projectWriteFile, (_event, rawPath: unknown, rawContent: unknown) =>
    projectFiles.writeFile(
      readString(rawPath, 'file path', MAX_PATH_LENGTH),
      readString(rawContent, 'file text', MAX_SAVE_LENGTH, true)
    )
  )

  ipcMain.handle(IPC.projectCreateFile, (_event, rawDir: unknown, rawName: unknown) =>
    projectFiles.createFile(
      readString(rawDir, 'folder path', MAX_PATH_LENGTH, true),
      readString(rawName, 'name', MAX_NAME_LENGTH)
    )
  )

  ipcMain.handle(IPC.projectCreateFolder, (_event, rawDir: unknown, rawName: unknown) =>
    projectFiles.createFolder(
      readString(rawDir, 'folder path', MAX_PATH_LENGTH, true),
      readString(rawName, 'name', MAX_NAME_LENGTH)
    )
  )

  ipcMain.handle(IPC.projectRename, (_event, rawPath: unknown, rawName: unknown) =>
    projectFiles.rename(
      readString(rawPath, 'file path', MAX_PATH_LENGTH),
      readString(rawName, 'name', MAX_NAME_LENGTH)
    )
  )

  ipcMain.handle(IPC.projectDelete, (_event, rawPath: unknown) =>
    projectFiles.remove(readString(rawPath, 'file path', MAX_PATH_LENGTH))
  )

  ipcMain.handle(IPC.projectSearchFiles, (_event, rawIncludeIgnored: unknown) =>
    projectFiles.searchFiles(rawIncludeIgnored === true)
  )

  ipcMain.handle(IPC.editorSessionLoad, () => editorSessionStore.load())
  ipcMain.handle(IPC.editorSessionSave, (_event, raw: unknown) => editorSessionStore.save(raw))

  return () => {
    for (const chat of activeChats.values()) chat.controller.abort()
    activeChats.clear()
    busySenders.clear()
    projectFiles.close()

    for (const channel of [
      IPC.appInfo,
      IPC.appOpenExternal,
      IPC.clipboardWriteText,
      IPC.settingsGet,
      IPC.settingsSave,
      IPC.modelsDetect,
      IPC.workspaceLoad,
      IPC.workspaceSave,
      IPC.chatStart,
      IPC.chatCancel,
      IPC.projectOpenDialog,
      IPC.projectOpen,
      IPC.projectClose,
      IPC.projectList,
      IPC.projectReadFile,
      IPC.projectWriteFile,
      IPC.projectCreateFile,
      IPC.projectCreateFolder,
      IPC.projectRename,
      IPC.projectDelete,
      IPC.projectSearchFiles,
      IPC.editorSessionLoad,
      IPC.editorSessionSave
    ]) {
      ipcMain.removeHandler(channel)
    }
  }
}
