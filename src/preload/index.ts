import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type ChatStreamEvent, type CometflowBridge } from '@shared/contracts'

/**
 * The only bridge between the renderer and the main process. The renderer
 * gets a small set of typed functions, never Node or ipcRenderer itself.
 */
const bridge: CometflowBridge = {
  platform: process.platform,
  app: {
    getInfo: () => ipcRenderer.invoke(IPC.appInfo),
    openExternal: (url) => ipcRenderer.invoke(IPC.appOpenExternal, url)
  },
  clipboard: {
    writeText: (text) => ipcRenderer.invoke(IPC.clipboardWriteText, text)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    save: (settings) => ipcRenderer.invoke(IPC.settingsSave, settings)
  },
  models: {
    detect: () => ipcRenderer.invoke(IPC.modelsDetect)
  },
  workspace: {
    load: () => ipcRenderer.invoke(IPC.workspaceLoad),
    save: (state) => ipcRenderer.invoke(IPC.workspaceSave, state)
  },
  chat: {
    start: (request) => ipcRenderer.invoke(IPC.chatStart, request),
    cancel: (requestId) => ipcRenderer.invoke(IPC.chatCancel, requestId),
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: ChatStreamEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.chatEvent, handler)
      return () => {
        ipcRenderer.removeListener(IPC.chatEvent, handler)
      }
    }
  }
}

contextBridge.exposeInMainWorld('cometflow', bridge)
