import { useCallback, useEffect, useRef, useState } from 'react'
import { Menu, Plus } from 'lucide-react'
import type { AppInfo, AppSettings } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { ApplyCodeDialog } from '@renderer/chat/ApplyCodeDialog'
import { ChatView } from '@renderer/chat/ChatView'
import type { ApplyCodeRequest } from '@renderer/chat/MarkdownContent'
import { Composer } from '@renderer/chat/Composer'
import { useChat } from '@renderer/chat/useChat'
import { EditorWorkspace } from '@renderer/editor/EditorWorkspace'
import { AgentPanel } from '@renderer/agent/AgentPanel'
import { AICodingPanel } from '@renderer/ai-coding/AICodingPanel'
import { CodebasePanel } from '@renderer/codebase/CodebasePanel'
import { PreviewPanel } from '@renderer/preview/PreviewPanel'
import { ApiPanel } from '@renderer/api/ApiPanel'
import { DataPanel } from '@renderer/data/DataPanel'
import { DebugPanel } from '@renderer/debug/DebugPanel'
import { TestPanel } from '@renderer/testing/TestPanel'
import { ExtensionsPanel } from '@renderer/extensions/ExtensionsPanel'
import { DeployPanel } from '@renderer/deploy/DeployPanel'
import { useEditorWorkspace } from '@renderer/editor/useEditorWorkspace'
import { GitHubPanel } from '@renderer/github/GitHubPanel'
import { GitHubProPanel } from '@renderer/github/GitHubProPanel'
import { ModelsPanel } from '@renderer/models/ModelsPanel'
import { SecurityPanel } from '@renderer/security/SecurityPanel'
import { TimeMachinePanel } from '@renderer/time-machine/TimeMachinePanel'
import { VisualizerPanel } from '@renderer/visualizer/VisualizerPanel'
import { WorkflowPanel } from '@renderer/workflow/WorkflowPanel'
import { MultiAgentPanel } from '@renderer/multi-agent/MultiAgentPanel'
import { RemoteToolsPanel } from '@renderer/remote-tools/RemoteToolsPanel'
import { ToolsPanel } from '@renderer/tools/ToolsPanel'
import { PackagesPanel } from '@renderer/packages/PackagesPanel'
import { ModelPicker } from '@renderer/model-manager/ModelPicker'
import { useModelManager } from '@renderer/model-manager/useModelManager'
import { SettingsDialog } from '@renderer/settings/SettingsDialog'
import { useSettings } from '@renderer/settings/useSettings'
import { EmptyState } from '@renderer/workspace/EmptyState'
import { stepAction, type OnboardingStepId } from '@renderer/workspace/onboarding-progress'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import { useWorkspace } from '@renderer/workspace/useWorkspace'
import { ActivityBar, type WorkspaceMode } from './ActivityBar'
import { ErrorBoundary } from './ErrorBoundary'
import { HelpDialog } from './HelpDialog'
import { OnboardingDialog } from './OnboardingDialog'
import { CometMark } from './Brand'
import { Sidebar } from './Sidebar'
import { TitleBar } from './TitleBar'
import { Toast } from './Toast'

interface WorkspaceAppProps {
  settings: AppSettings
  saveSettings: (next: AppSettings) => Promise<AppSettings>
}

function WorkspaceApp({ settings, saveSettings }: WorkspaceAppProps) {
  const [mode, setMode] = useState<WorkspaceMode>('chat')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [draft, setDraft] = useState('')
  const [focusToken, setFocusToken] = useState(0)
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)
  const [applyRequest, setApplyRequest] = useState<ApplyCodeRequest | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const toastIdRef = useRef(0)
  const autoSelectingRef = useRef(false)

  const showToast = useCallback((message: string) => {
    toastIdRef.current += 1
    setToast({ id: toastIdRef.current, message })
  }, [])

  const workspace = useWorkspace()
  const {
    ready: workspaceReady,
    state: workspaceState,
    activeThread,
    error: workspaceError,
    selectThread,
    startNewChat,
    deleteThread
  } = workspace

  const models = useModelManager(settings.ollamaUrl)
  const chat = useChat(settings, workspace)
  const { activeStream, send: sendMessage, stop: stopStream } = chat

  const editor = useEditorWorkspace({
    showIgnoredFolders: settings.showIgnoredFolders,
    formatOnSave: settings.formatOnSave,
    onError: showToast
  })

  useEffect(() => {
    let cancelled = false
    window.cometflow.app
      .getInfo()
      .then((info) => {
        if (!cancelled) setAppInfo(info)
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    try {
      if (window.localStorage.getItem('cometflow.onboarding.v1') !== 'done') {
        setOnboardingOpen(true)
      }
    } catch {
      setOnboardingOpen(true)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3_600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (workspaceError) showToast(`Could not save your chats: ${workspaceError}`)
  }, [workspaceError, showToast])

  useEffect(() => {
    const root = document.documentElement
    const apply = (): void => {
      let resolved = settings.appTheme
      if (resolved === 'system') {
        resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
      }
      root.dataset.appTheme = resolved
      root.classList.toggle('app-theme--dark', resolved === 'dark')
      root.classList.toggle('reduced-motion', settings.reducedMotion === true)
    }
    apply()
    if (settings.appTheme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (): void => apply()
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [settings.appTheme, settings.reducedMotion])

  useEffect(() => {
    const catalog = models.catalog
    if (!catalog?.online || settings.selectedModel !== null) return

    const firstModel = catalog.models[0]
    if (!firstModel || autoSelectingRef.current) return

    autoSelectingRef.current = true
    void saveSettings({ ...settings, selectedModel: firstModel.name })
      .then(() => {
        showToast(`Selected ${firstModel.name}`)
      })
      .catch((caught: unknown) => {
        showToast(userMessageFromError(caught))
      })
      .finally(() => {
        autoSelectingRef.current = false
      })
  }, [models.catalog, settings, saveSettings, showToast])

  const handleSelectModel = useCallback(
    (name: string) => {
      if (settings.selectedModel === name) return
      void saveSettings({ ...settings, selectedModel: name }).catch((caught: unknown) => {
        showToast(userMessageFromError(caught))
      })
    },
    [settings, saveSettings, showToast]
  )

  const handleSaveSettings = useCallback(
    async (next: AppSettings): Promise<void> => {
      await saveSettings(next)
      showToast('Settings saved on this device.')
    },
    [saveSettings, showToast]
  )

  const handleChangeSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      void saveSettings({ ...settings, ...patch }).catch((caught: unknown) => {
        showToast(userMessageFromError(caught))
      })
    },
    [settings, saveSettings, showToast]
  )

  const openFolderPath = editor.openFolderPath
  const handleOpenFolderFromGit = useCallback(
    async (path: string): Promise<void> => {
      const opened = await openFolderPath(path)
      if (opened) setMode('code')
    },
    [openFolderPath]
  )

  const handleSaveGithubClientId = useCallback(
    async (clientId: string | null): Promise<void> => {
      await saveSettings({ ...settings, githubClientId: clientId })
      showToast(clientId ? 'GitHub client ID saved.' : 'GitHub client ID removed.')
    },
    [saveSettings, settings, showToast]
  )

  const openEditorFile = editor.openFile
  const handleOpenFileFromGit = useCallback(
    (path: string): void => {
      void openEditorFile(path)
    },
    [openEditorFile]
  )

  const canApplyCode = editor.folder !== null
  const handleRequestApply = useCallback((request: ApplyCodeRequest) => {
    setApplyRequest(request)
  }, [])

  const reloadEditorFile = editor.reloadFile
  const handleCodeApplied = useCallback(
    (saved: { path: string }) => {
      setApplyRequest(null)
      showToast(`Applied to ${saved.path}`)
      void reloadEditorFile(saved.path)
    },
    [reloadEditorFile, showToast]
  )

  const handleSelectThread = useCallback(
    (id: string) => {
          if (id === workspaceState.activeThreadId) return
    setDraft('')
    selectThread(id)
    setFocusToken((value) => value + 1)
    setSidebarOpen(false)
  },
    [workspaceState.activeThreadId, selectThread]
  )

  const handleNewChat = useCallback(() => {
    startNewChat()
    setDraft('')
    setFocusToken((value) => value + 1)
    setSidebarOpen(false)
  }, [startNewChat])

  const handlePickPrompt = useCallback((prompt: string) => {
    setDraft(prompt)
    setFocusToken((value) => value + 1)
  }, [])

  const handleDeleteThread = useCallback(
    (id: string) => {
      if (activeStream?.threadId === id) stopStream()
      deleteThread(id)
    },
    [activeStream?.threadId, stopStream, deleteThread]
  )

  const catalog = models.catalog
  const selectedModel = settings.selectedModel
  const isCloudModel = Boolean(selectedModel && selectedModel.includes('::'))
  const selectedModelInstalled = isCloudModel
    ? true
    : Boolean(catalog?.online && selectedModel && catalog.models.some((model) => model.name === selectedModel))

  const streamingHere =
    activeStream !== null && activeThread !== null && activeStream.threadId === activeThread.id

  let blockedReason: string | null = null
  if (activeStream && activeStream.threadId !== activeThread?.id) {
    blockedReason = 'A reply is still finishing in another chat. Open that chat to stop it.'
  } else if (!catalog) {
    blockedReason = 'Looking for Ollama on this computer…'
  } else if (!catalog.online) {
    blockedReason = 'Ollama is offline. Start it, then check again in the model picker.'
  } else if (!selectedModel) {
    blockedReason =
      catalog.models.length === 0
        ? 'No models installed yet. Pull one with Ollama, then refresh the model picker.'
        : 'Choose an installed model from the picker to start.'
  } else if (!selectedModelInstalled) {
    blockedReason = `The selected model "${selectedModel}" is not installed. Choose another model.`
  }

  const canSend = blockedReason === null && activeStream === null

  const handleSend = useCallback(() => {
    if (!canSend) return
    setDraft('')
    sendMessage(draft)
    setFocusToken((value) => value + 1)
  }, [canSend, draft, sendMessage])

  if (!workspaceReady) {
    return (
      <div className="splash" role="status">
        <CometMark size={52} />
        <p className="splash__text">Opening your workspace…</p>
      </div>
    )
  }

  return (
    <>
      <div className="app__layout">
        <ActivityBar mode={mode} onChange={setMode} />

        {mode === 'code' ? (
          <ErrorBoundary label="Editor">
            <EditorWorkspace
            controller={editor}
            settings={settings}
            onChangeSettings={handleChangeSettings}
            onOpenSettings={() => setSettingsOpen(true)}
            installedModels={models.catalog?.models.map((model) => model.name) ?? []}
            ollamaOnline={models.catalog?.online ?? false}
          />
          </ErrorBoundary>
        ) : mode === 'models' ? (
          <ErrorBoundary label="Models">
            <ModelsPanel settings={settings} selectedModel={settings.selectedModel} onSelectModel={handleSelectModel} />
          </ErrorBoundary>
        ) : mode === 'agent' ? (
          <ErrorBoundary label="Agent">
            <AgentPanel
              folderPath={editor.folder?.path ?? null}
              openFilePath={editor.activeTab?.path ?? null}
              settingsModel={settings.selectedModel}
              onFilesChanged={(paths) => {
                for (const path of paths) void editor.reloadFile(path)
              }}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </ErrorBoundary>
        ) : mode === 'codebase' ? (
          <ErrorBoundary label="Codebase">
            <CodebasePanel openFilePath={editor.activeTab?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'preview' ? (
          <ErrorBoundary label="Preview">
            <PreviewPanel folderPath={editor.folder?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'api' ? (
          <ErrorBoundary label="API">
            <ApiPanel />
          </ErrorBoundary>
        ) : mode === 'security' ? (
          <ErrorBoundary label="Security">
            <SecurityPanel folderPath={editor.folder?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'tools' ? (
          <ErrorBoundary label="Tools">
            <ToolsPanel folderPath={editor.folder?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'timemachine' ? (
          <ErrorBoundary label="Time Machine">
            <TimeMachinePanel folderPath={editor.folder?.path ?? null} openFilePath={editor.activeTab?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'visualizer' ? (
          <ErrorBoundary label="Visualizer">
            <VisualizerPanel />
          </ErrorBoundary>
        ) : mode === 'workflow' ? (
          <ErrorBoundary label="Workflow">
            <WorkflowPanel folderPath={editor.folder?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'multiagent' ? (
          <ErrorBoundary label="Multi-agent">
            <MultiAgentPanel />
          </ErrorBoundary>
        ) : mode === 'remotetools' ? (
          <ErrorBoundary label="Remote tools">
            <RemoteToolsPanel />
          </ErrorBoundary>
        ) : mode === 'data' ? (
          <ErrorBoundary label="Data">
            <DataPanel />
          </ErrorBoundary>
        ) : mode === 'debug' ? (
          <ErrorBoundary label="Debug">
            <DebugPanel />
          </ErrorBoundary>
        ) : mode === 'testing' ? (
          <ErrorBoundary label="Testing">
            <TestPanel />
          </ErrorBoundary>
        ) : mode === 'extensions' ? (
          <ErrorBoundary label="Extensions">
            <ExtensionsPanel />
          </ErrorBoundary>
        ) : mode === 'ai' ? (
          <ErrorBoundary label="AI coding">
            <AICodingPanel folderPath={editor.folder?.path ?? null} openFilePath={editor.activeTab?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'deploy' ? (
          <ErrorBoundary label="Deploy">
            <DeployPanel folderPath={editor.folder?.path ?? null} />
          </ErrorBoundary>
        ) : mode === 'packages' ? (
          <ErrorBoundary label="Packages">
            <PackagesPanel
              folderPath={editor.folder?.path ?? null}
              settings={settings}
              onOpenFolder={() => setMode('code')}
            />
          </ErrorBoundary>
        ) : mode === 'github' ? (
          <ErrorBoundary label="GitHub">
            <GitHubProPanel folderPath={editor.folder?.path ?? null} settings={settings} />
          </ErrorBoundary>
        ) : mode === 'git' ? (
          <ErrorBoundary label="Source control">
            <GitHubPanel
              folderPath={editor.folder?.path ?? null}
              settings={settings}
              onOpenFolder={handleOpenFolderFromGit}
              onOpenFile={handleOpenFileFromGit}
              onSaveClientId={handleSaveGithubClientId}
            />
          </ErrorBoundary>
        ) : (
          <>
            {sidebarOpen && (
              <div
                className="sidebar-backdrop sidebar-backdrop--open"
                onClick={() => setSidebarOpen(false)}
                aria-hidden="true"
              />
            )}
            <Sidebar
              open={sidebarOpen}
              onClose={() => setSidebarOpen(false)}
              threads={workspaceState.threads}
              activeThreadId={workspaceState.activeThreadId}
              streamingThreadId={activeStream?.threadId ?? null}
              onSelectThread={handleSelectThread}
              onDeleteThread={handleDeleteThread}
              onNewChat={handleNewChat}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenHelp={() => setHelpOpen(true)}
              modelPicker={
                <ModelPicker
                  catalog={catalog}
                  checking={models.checking}
                  selectedModel={selectedModel}
                  disabled={activeStream !== null}
                  onSelect={handleSelectModel}
                  onRefresh={() => void models.refresh()}
                />
              }
            />

            <main className="main">
              <header className="main__header">
                <button
                  type="button"
                  className="sidebar-toggle"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Open chats"
                  title="Chats"
                >
                  <Menu size={18} aria-hidden="true" />
                </button>
                <div className="main__heading">
                  <span
                    className={`main__title${activeThread ? '' : ' main__title--quiet'}`}
                    title={activeThread?.title}
                  >
                    {activeThread ? activeThread.title : 'New conversation'}
                  </span>
                </div>

                {activeThread && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={handleNewChat}
                  >
                    <Plus size={15} aria-hidden="true" />
                    New chat
                  </button>
                )}
              </header>

              <div className="main__scroll">
                {activeThread ? (
                  <ChatView
                    key={activeThread.id}
                    thread={activeThread}
                    onApplyCode={canApplyCode ? handleRequestApply : undefined}
                  />
                ) : blockedReason ? (
                  <PanelEmptyState
                    title="No AI provider connected"
                    description={blockedReason}
                    actionLabel="Open models"
                    onAction={() => setMode('models')}
                  />
                ) : (
                  <EmptyState
                    onPickPrompt={handlePickPrompt}
                    onStepAction={(stepId: OnboardingStepId) => {
                      const action = stepAction(stepId)
                      if (action === 'open-folder') {
                        void editor.openFolderDialog().then((opened) => {
                          if (opened) setMode('code')
                        })
                      } else if (action === 'open-models') {
                        setMode('models')
                      } else if (action === 'focus-chat') {
                        setFocusToken((value) => value + 1)
                      } else if (action === 'open-source-control') {
                        setMode('git')
                      }
                    }}
                  />
                )}
              </div>

              <Composer
                draft={draft}
                onDraftChange={setDraft}
                onSend={handleSend}
                onStop={stopStream}
                canSend={canSend}
                blockedReason={blockedReason}
                streaming={streamingHere}
                modelName={selectedModel}
                modelReady={selectedModelInstalled}
                sendOnEnter={settings.sendOnEnter}
                focusToken={focusToken}
              />
            </main>
          </>
        )}
      </div>

      {settingsOpen && (
        <SettingsDialog
          initialSettings={settings}
          dataPath={appInfo?.dataPath}
          onSave={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {applyRequest && (
        <ApplyCodeDialog
          request={applyRequest}
          onClose={() => setApplyRequest(null)}
          onApplied={handleCodeApplied}
        />
      )}

      <HelpDialog
        open={helpOpen}
        onShowWelcome={() => {
          setHelpOpen(false)
          setOnboardingOpen(true)
        }}
        onClose={() => setHelpOpen(false)}
      />
      <OnboardingDialog
        open={onboardingOpen}
        onClose={() => {
          setOnboardingOpen(false)
          try {
            window.localStorage.setItem('cometflow.onboarding.v1', 'done')
          } catch {
            // Ignore storage failures.
          }
        }}
      />
      {toast && <Toast key={toast.id} message={toast.message} />}
    </>
  )
}

function Splash() {
  return (
    <div className="splash" role="status">
      <CometMark size={52} />
      <p className="splash__text">Opening your workspace…</p>
    </div>
  )
}

function StartupError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="splash">
      <div className="startup-error" role="alert">
        <CometMark size={46} />
        <h1 className="startup-error__title">Cometflow could not load your settings.</h1>
        <p className="startup-error__copy">{message}</p>
        <button type="button" className="btn btn--primary" onClick={onRetry}>
          Try again
        </button>
      </div>
    </div>
  )
}

export function App() {
  const settingsController = useSettings()
  const isWindows = window.cometflow.platform === 'win32'

  return (
    <div className={`app${isWindows ? ' app--windows' : ''}`}>
      <TitleBar />

      {settingsController.settings ? (
        <WorkspaceApp
          settings={settingsController.settings}
          saveSettings={settingsController.save}
        />
      ) : settingsController.loading ? (
        <Splash />
      ) : (
        <StartupError
          message={settingsController.error ?? 'Settings could not be loaded.'}
          onRetry={() => {
            void settingsController.reload()
          }}
        />
      )}
    </div>
  )
}
