import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import type { EditorTab, EditorTheme } from '@shared/contracts'
import { monaco, monacoThemeName } from './monaco'
import './editor.css'

export interface EditorCursor {
  line: number
  column: number
}

export interface EditorProblem {
  path: string
  severity: 'error' | 'warning' | 'info'
  message: string
  line: number
  column: number
}

export interface EditorHandle {
  focus: () => void
  find: () => void
  goTo: (line: number, column: number) => void
  layout: () => void
}

import { resolveAutocompleteModel, buildAutocompleteContext, DEFAULT_AUTOCOMPLETE_DEBOUNCE_MS } from '@shared/autocomplete'

interface MonacoEditorProps {
  tabs: EditorTab[]
  activePath: string | null
  theme: EditorTheme
  wordWrap: boolean
  minimap: boolean
  fontSize: number
  tabSize: number
  autocompleteEnabled: boolean
  autocompleteModel: string | null
  autocompleteMaxChars: number
  installedModels: string[]
  selectedModel: string | null
  ollamaOnline: boolean
  onChange: (path: string, content: string) => void
  onCursor: (cursor: EditorCursor | null) => void
  onProblems: (problems: EditorProblem[]) => void
  onSave: () => void
  onSaveAll: () => void
  onCloseTab: () => void
  onQuickOpen: () => void
  onCommandPalette: () => void
  onSearchProject: () => void
  ref?: Ref<EditorHandle>
}

export function MonacoEditor({
  tabs,
  activePath,
  theme,
  wordWrap,
  minimap,
  fontSize,
  tabSize,
  autocompleteEnabled,
  autocompleteModel,
  autocompleteMaxChars,
  installedModels,
  selectedModel,
  ollamaOnline,
  onChange,
  onCursor,
  onProblems,
  onSave,
  onSaveAll,
  onCloseTab,
  onQuickOpen,
  onCommandPalette,
  onSearchProject,
  ref
}: MonacoEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const modelsRef = useRef(new Map<string, monaco.editor.ITextModel>())
  const pathByUriRef = useRef(new Map<string, string>())
  const viewStatesRef = useRef(new Map<string, monaco.editor.ICodeEditorViewState | null>())

  const handlersRef = useRef({
    onChange,
    onCursor,
    onProblems,
    onSave,
    onSaveAll,
    onCloseTab,
    onQuickOpen,
    onCommandPalette,
    onSearchProject
  })
  useEffect(() => {
    handlersRef.current = {
      onChange,
      onCursor,
      onProblems,
      onSave,
      onSaveAll,
      onCloseTab,
      onQuickOpen,
      onCommandPalette,
      onSearchProject
    }
  })

  const initialRef = useRef({ theme, wordWrap, minimap, fontSize, tabSize })
  useEffect(() => {
    initialRef.current = { theme, wordWrap, minimap, fontSize, tabSize }
  })

  const autocompleteConfigRef = useRef({
    enabled: autocompleteEnabled,
    model: autocompleteModel,
    maxChars: autocompleteMaxChars,
    installedModels,
    selectedModel,
    ollamaOnline
  })
  useEffect(() => {
    autocompleteConfigRef.current = {
      enabled: autocompleteEnabled,
      model: autocompleteModel,
      maxChars: autocompleteMaxChars,
      installedModels,
      selectedModel,
      ollamaOnline
    }
  })

  const collectProblems = useCallback(() => {
    const paths = new Set(modelsRef.current.keys())
    const problems: EditorProblem[] = []

    for (const marker of monaco.editor.getModelMarkers({})) {
      const path = pathByUriRef.current.get(marker.resource.toString())
      if (!path || !paths.has(path)) continue

      const severity =
        marker.severity === monaco.MarkerSeverity.Error
          ? 'error'
          : marker.severity === monaco.MarkerSeverity.Warning
            ? 'warning'
            : 'info'
      problems.push({
        path,
        severity,
        message: marker.message,
        line: marker.startLineNumber,
        column: marker.startColumn
      })
    }

    problems.sort(
      (left, right) =>
        left.path.localeCompare(right.path) ||
        left.line - right.line ||
        left.column - right.column
    )
    handlersRef.current.onProblems(problems)
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const initial = initialRef.current
    const editor = monaco.editor.create(container, {
      model: null,
      theme: monacoThemeName(initial.theme),
      automaticLayout: true,
      fontSize: initial.fontSize,
      fontFamily: "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace",
      fontLigatures: true,
      minimap: { enabled: initial.minimap, renderCharacters: false, showSlider: 'mouseover' },
      wordWrap: initial.wordWrap ? 'on' : 'off',
      lineNumbers: 'on',
      lineNumbersMinChars: 3,
      glyphMargin: false,
      folding: true,
      renderLineHighlight: 'all',
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      padding: { top: 14, bottom: 24 },
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: true, indentation: true },
      tabSize: initial.tabSize,
      detectIndentation: true,
      stickyScroll: { enabled: false },
      fixedOverflowWidgets: true,
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false }
    })
    editorRef.current = editor

    const models = modelsRef.current
    const pathByUri = pathByUriRef.current
    const viewStates = viewStatesRef.current

    const contentSub = editor.onDidChangeModelContent(() => {
      const model = editor.getModel()
      if (!model) return
      const path = pathByUri.get(model.uri.toString())
      if (!path) return
      handlersRef.current.onChange(path, model.getValue())
    })

    const cursorSub = editor.onDidChangeCursorPosition((event) => {
      if (!editor.getModel()) return
      handlersRef.current.onCursor({
        line: event.position.lineNumber,
        column: event.position.column
      })
    })

    const markerSub = monaco.editor.onDidChangeMarkers(() => collectProblems())

    const showingRef = { current: false }
    const inlineProvider = monaco.languages.registerInlineCompletionsProvider('*', {
      provideInlineCompletions: async (model, position, _context, token) => {
        if (showingRef.current) return { items: [] }
        const config = autocompleteConfigRef.current
        const resolvedModel = resolveAutocompleteModel(
          config.installedModels,
          config.model,
          config.selectedModel
        )
        if (!config.enabled || !config.ollamaOnline || !resolvedModel) return { items: [] }

        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, DEFAULT_AUTOCOMPLETE_DEBOUNCE_MS)
          token.onCancellationRequested(() => {
            window.clearTimeout(timer)
            resolve()
          })
        })
        if (token.isCancellationRequested) return { items: [] }

        const fullText = model.getValue()
        const offset = model.getOffsetAt(position)
        const { prefix, suffix } = buildAutocompleteContext(fullText, offset)
        if (prefix.trim().length === 0 && suffix.trim().length === 0) return { items: [] }

        const requestId = `ac-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        try {
          const result = await window.cometflow.autocomplete.complete({
            requestId,
            model: resolvedModel,
            prefix,
            suffix,
            language: model.getLanguageId(),
            maxChars: config.maxChars
          })
          if (token.isCancellationRequested) return { items: [] }
          const suggestion = result.suggestion
          if (suggestion.length === 0) return { items: [] }
          showingRef.current = true
          return {
            items: [
              {
                insertText: suggestion,
                range: new monaco.Range(
                  position.lineNumber,
                  position.column,
                  position.lineNumber,
                  position.column
                )
              }
            ]
          }
        } catch {
          return { items: [] }
        }
      },
      disposeInlineCompletions: () => {
        showingRef.current = false
      }
    })

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () =>
      handlersRef.current.onSave()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyS, () =>
      handlersRef.current.onSaveAll()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyW, () =>
      handlersRef.current.onCloseTab()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () =>
      handlersRef.current.onQuickOpen()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyP, () =>
      handlersRef.current.onCommandPalette()
    )
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () =>
      handlersRef.current.onSearchProject()
    )

    return () => {
      inlineProvider.dispose()
      markerSub.dispose()
      contentSub.dispose()
      cursorSub.dispose()
      editor.dispose()
      editorRef.current = null
      for (const model of models.values()) model.dispose()
      models.clear()
      pathByUri.clear()
      viewStates.clear()
    }
  }, [collectProblems])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return

    const models = modelsRef.current
    const pathByUri = pathByUriRef.current
    const alive = new Set(tabs.map((tab) => tab.path))
    let modelsChanged = false

    for (const [path, model] of Array.from(models.entries())) {
      if (alive.has(path)) continue
      if (editor.getModel() === model) editor.setModel(null)
      pathByUri.delete(model.uri.toString())
      model.dispose()
      models.delete(path)
      viewStatesRef.current.delete(path)
      modelsChanged = true
    }

    for (const tab of tabs) {
      const existing = models.get(tab.path)
      if (!existing) {
        const uri = monaco.Uri.from({ scheme: 'file', path: `/${tab.path}` })
        const model = monaco.editor.createModel(tab.content, tab.language, uri)
        models.set(tab.path, model)
        pathByUri.set(uri.toString(), tab.path)
        modelsChanged = true
      } else if (existing.getLanguageId() !== tab.language) {
        monaco.editor.setModelLanguage(existing, tab.language)
      }
    }

    const previousModel = editor.getModel()
    const previousPath = previousModel ? pathByUri.get(previousModel.uri.toString()) : undefined
    const nextModel = activePath ? (models.get(activePath) ?? null) : null

    if (nextModel !== previousModel) {
      if (previousPath && previousModel) {
        viewStatesRef.current.set(previousPath, editor.saveViewState())
      }
      editor.setModel(nextModel)
      if (nextModel && activePath) {
        const savedState = viewStatesRef.current.get(activePath)
        if (savedState) editor.restoreViewState(savedState)
        const position = editor.getPosition()
        handlersRef.current.onCursor(
          position ? { line: position.lineNumber, column: position.column } : null
        )
        editor.focus()
      } else {
        handlersRef.current.onCursor(null)
      }
    }

    if (modelsChanged) collectProblems()
  }, [tabs, activePath, collectProblems])

  useEffect(() => {
    monaco.editor.setTheme(monacoThemeName(theme))
  }, [theme])

  useEffect(() => {
    editorRef.current?.updateOptions({ wordWrap: wordWrap ? 'on' : 'off' })
  }, [wordWrap])

  useEffect(() => {
    editorRef.current?.updateOptions({
      minimap: { enabled: minimap, renderCharacters: false, showSlider: 'mouseover' }
    })
  }, [minimap])

  useEffect(() => {
    editorRef.current?.updateOptions({ fontSize })
  }, [fontSize])

  useEffect(() => {
    editorRef.current?.updateOptions({ tabSize })
  }, [tabSize])

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        editorRef.current?.focus()
      },
      find() {
        const editor = editorRef.current
        if (!editor?.getModel()) return
        editor.focus()
        void editor.getAction('actions.find')?.run()
      },
      goTo(line, column) {
        const editor = editorRef.current
        const model = editor?.getModel()
        if (!editor || !model) return

        const lineNumber = Math.min(Math.max(1, line), model.getLineCount())
        const maxColumn = model.getLineMaxColumn(lineNumber)
        const position = { lineNumber, column: Math.min(Math.max(1, column), maxColumn) }
        editor.setPosition(position)
        editor.revealPositionInCenter(position)
        editor.focus()
      },
      layout() {
        editorRef.current?.layout()
      }
    }),
    []
  )

  return <div className="editor-host" ref={containerRef} />
}
