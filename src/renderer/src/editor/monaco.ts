import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker&inline'
import CssWorker from 'monaco-editor/languages/features/css/css.worker?worker&inline'
import HtmlWorker from 'monaco-editor/languages/features/html/html.worker?worker&inline'
import JsonWorker from 'monaco-editor/languages/features/json/json.worker?worker&inline'
import TsWorker from 'monaco-editor/languages/features/typescript/ts.worker?worker&inline'
import type { EditorTheme } from '@shared/contracts'

/**
 * Monaco setup for the renderer. Everything is bundled locally: no CDN, no
 * network. Workers are inlined as blob URLs so they load under the app's
 * file:// origin and the production CSP (`worker-src 'self' blob:`).
 */
const environment: monaco.Environment = {
  getWorker(_workerId, label) {
    switch (label) {
      case 'json':
        return new JsonWorker()
      case 'css':
      case 'scss':
      case 'less':
        return new CssWorker()
      case 'html':
      case 'handlebars':
      case 'razor':
        return new HtmlWorker()
      case 'typescript':
      case 'javascript':
        return new TsWorker()
      default:
        return new EditorWorker()
    }
  }
}

self.MonacoEnvironment = environment

/* -------------------------------------------------------------------------- */
/* Themes                                                                      */
/* -------------------------------------------------------------------------- */

monaco.editor.defineTheme('cometflow-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '7a8794', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'd1451a' },
    { token: 'string', foreground: '1d8a5f' },
    { token: 'number', foreground: 'b0601a' },
    { token: 'type', foreground: '2f5fb3' },
    { token: 'type.identifier', foreground: '2f5fb3' },
    { token: 'identifier', foreground: '24313d' },
    { token: 'delimiter', foreground: '5f6c79' },
    { token: 'tag', foreground: '2f5fb3' },
    { token: 'attribute.name', foreground: 'd1451a' },
    { token: 'attribute.value', foreground: '1d8a5f' }
  ],
  colors: {
    'editor.background': '#ffffff',
    'editor.foreground': '#24313d',
    'editor.lineHighlightBackground': '#f5f8fa',
    'editorLineNumber.foreground': '#a7b2be',
    'editorLineNumber.activeForeground': '#17212b',
    'editorCursor.foreground': '#ff5a2a',
    'editor.selectionBackground': '#ffd9c9',
    'editor.inactiveSelectionBackground': '#ffece4',
    'editorIndentGuide.background1': '#e9eef2',
    'editorIndentGuide.activeBackground1': '#c6d0d9',
    'editorWhitespace.foreground': '#d5dde4',
    'editorGutter.background': '#ffffff',
    'editorBracketMatch.background': '#ff5a2a1f',
    'editorBracketMatch.border': '#ff5a2a66',
    'editorWidget.background': '#ffffff',
    'editorWidget.border': '#dce2e8',
    'editorSuggestWidget.background': '#ffffff',
    'editorSuggestWidget.border': '#dce2e8',
    'editorSuggestWidget.selectedBackground': '#fff0e9',
    'editorHoverWidget.background': '#ffffff',
    'editorHoverWidget.border': '#dce2e8',
    'minimap.background': '#fbfcfd',
    'scrollbarSlider.background': '#c3cdd666',
    'scrollbarSlider.hoverBackground': '#a8b4bf88',
    'scrollbarSlider.activeBackground': '#a8b4bfaa',
    focusBorder: '#ff5a2a',
    'input.background': '#fbfcfd',
    'input.border': '#c6d0d9',
    'list.hoverBackground': '#f3f5f7',
    'list.activeSelectionBackground': '#ffe8de',
    'list.activeSelectionForeground': '#17212b',
    'editorError.foreground': '#c63a2e',
    'editorWarning.foreground': '#b0601a',
    'editorInfo.foreground': '#2f5fb3'
  }
})

monaco.editor.defineTheme('cometflow-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '788d9f', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'ff8e6b' },
    { token: 'string', foreground: 'b9e28c' },
    { token: 'number', foreground: 'f3c37e' },
    { token: 'type', foreground: 'd8b4fe' },
    { token: 'type.identifier', foreground: 'd8b4fe' },
    { token: 'identifier', foreground: 'dce6ef' },
    { token: 'delimiter', foreground: 'a9bacb' },
    { token: 'tag', foreground: '7ec8ff' },
    { token: 'attribute.name', foreground: 'ff8e6b' },
    { token: 'attribute.value', foreground: 'b9e28c' }
  ],
  colors: {
    'editor.background': '#111a23',
    'editor.foreground': '#dce6ef',
    'editor.lineHighlightBackground': '#18232e',
    'editorLineNumber.foreground': '#4c5e70',
    'editorLineNumber.activeForeground': '#e6eef6',
    'editorCursor.foreground': '#ff7a4d',
    'editor.selectionBackground': '#ff5a2a40',
    'editor.inactiveSelectionBackground': '#ff5a2a26',
    'editorIndentGuide.background1': '#1f2c38',
    'editorIndentGuide.activeBackground1': '#324456',
    'editorWhitespace.foreground': '#33465a',
    'editorGutter.background': '#111a23',
    'editorBracketMatch.background': '#ff5a2a2e',
    'editorBracketMatch.border': '#ff5a2a80',
    'editorWidget.background': '#18232e',
    'editorWidget.border': '#2a3a4a',
    'editorSuggestWidget.background': '#18232e',
    'editorSuggestWidget.border': '#2a3a4a',
    'editorSuggestWidget.selectedBackground': '#243444',
    'editorHoverWidget.background': '#18232e',
    'editorHoverWidget.border': '#2a3a4a',
    'minimap.background': '#0e1720',
    'scrollbarSlider.background': '#ffffff22',
    'scrollbarSlider.hoverBackground': '#ffffff33',
    'scrollbarSlider.activeBackground': '#ffffff44',
    focusBorder: '#ff5a2a',
    'input.background': '#0e1720',
    'input.border': '#2a3a4a',
    'list.hoverBackground': '#1b2836',
    'list.activeSelectionBackground': '#243444',
    'list.activeSelectionForeground': '#ffffff',
    'editorError.foreground': '#ff8a80',
    'editorWarning.foreground': '#f3c37e',
    'editorInfo.foreground': '#7ec8ff'
  }
})

export function monacoThemeName(theme: EditorTheme): string {
  return theme === 'dark' ? 'cometflow-dark' : 'cometflow-light'
}

/* -------------------------------------------------------------------------- */
/* Language services                                                           */
/* -------------------------------------------------------------------------- */

// Real TypeScript and JavaScript checking from the bundled TS worker. Files
// are checked one at a time; project-wide imports are not resolved.
const sharedCompilerOptions = {
  target: monaco.typescript.ScriptTarget.ESNext,
  module: monaco.typescript.ModuleKind.ESNext,
  jsx: monaco.typescript.JsxEmit.ReactJSX,
  allowNonTsExtensions: true,
  esModuleInterop: true,
  skipLibCheck: true
}

monaco.typescript.typescriptDefaults.setCompilerOptions({
  ...sharedCompilerOptions,
  strict: true,
  allowJs: true
})
monaco.typescript.typescriptDefaults.setDiagnosticsOptions({
  noSemanticValidation: false,
  noSyntaxValidation: false
})

monaco.typescript.javascriptDefaults.setCompilerOptions({
  ...sharedCompilerOptions,
  allowJs: true,
  checkJs: false
})
monaco.typescript.javascriptDefaults.setDiagnosticsOptions({
  noSemanticValidation: true,
  noSyntaxValidation: false
})

monaco.json.jsonDefaults.setDiagnosticsOptions({
  validate: true,
  allowComments: true
})

/* -------------------------------------------------------------------------- */
/* Editor font                                                                 */
/* -------------------------------------------------------------------------- */

export const EDITOR_FONT_FAMILY = "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace"

/**
 * Monaco measures character widths once per font and caches them. The bundled
 * JetBrains Mono face uses `font-display: swap`, so on a cold start Monaco can
 * measure the fallback face (Consolas on Windows) before the real face loads.
 * The caret and mouse clicks then use the wrong width after the swap. Ask the
 * browser for the face at the editor size so it is ready when we remeasure.
 */
export function preloadEditorFont(fontSize: number): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve()
  return document.fonts
    .load(`normal normal 400 ${fontSize}px "JetBrains Mono Variable"`)
    .then(() => undefined)
    .catch(() => undefined)
}

/** Calls `onFontsLoaded` when the browser finishes loading editor font faces. */
export function watchEditorFonts(onFontsLoaded: () => void): () => void {
  if (typeof document === 'undefined' || !document.fonts) return () => undefined
  const handleLoadingDone = (): void => onFontsLoaded()
  document.fonts.addEventListener('loadingdone', handleLoadingDone)
  let active = true
  void document.fonts.ready.then(() => {
    if (active) onFontsLoaded()
  })
  return () => {
    active = false
    document.fonts.removeEventListener('loadingdone', handleLoadingDone)
  }
}

export { monaco }
