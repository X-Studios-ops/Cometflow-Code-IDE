import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EDITOR_FONT_SIZE,
  DEFAULT_EDITOR_THEME,
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  clampEditorFontSize,
  createDefaultSettings,
  normalizeGithubClientId,
  sanitizeSettings
} from './settings'

describe('editor settings', () => {
  it('has safe defaults', () => {
    const defaults = createDefaultSettings()
    expect(defaults.editorTheme).toBe(DEFAULT_EDITOR_THEME)
    expect(defaults.editorFontSize).toBe(DEFAULT_EDITOR_FONT_SIZE)
    expect(defaults.editorWordWrap).toBe(false)
    expect(defaults.editorMinimap).toBe(true)
    expect(defaults.showIgnoredFolders).toBe(false)
  })

  it('fills editor defaults when older settings files lack the new fields', () => {
    const settings = sanitizeSettings({
      ollamaUrl: '127.0.0.1:11434',
      selectedModel: 'qwen2.5-coder:7b',
      systemPrompt: 'Hi',
      temperature: 0.4,
      sendOnEnter: false
    })

    expect(settings.ollamaUrl).toBe('http://127.0.0.1:11434')
    expect(settings.sendOnEnter).toBe(false)
    expect(settings.editorTheme).toBe('light')
    expect(settings.editorFontSize).toBe(DEFAULT_EDITOR_FONT_SIZE)
    expect(settings.editorWordWrap).toBe(false)
    expect(settings.editorMinimap).toBe(true)
    expect(settings.showIgnoredFolders).toBe(false)
  })

  it('keeps valid editor values', () => {
    const settings = sanitizeSettings({
      editorTheme: 'dark',
      editorWordWrap: true,
      editorMinimap: false,
      editorFontSize: 18,
      showIgnoredFolders: true
    })

    expect(settings.editorTheme).toBe('dark')
    expect(settings.editorWordWrap).toBe(true)
    expect(settings.editorMinimap).toBe(false)
    expect(settings.editorFontSize).toBe(18)
    expect(settings.showIgnoredFolders).toBe(true)
  })

  it('falls back on wrong types', () => {
    const settings = sanitizeSettings({
      editorTheme: 'neon',
      editorWordWrap: 'yes',
      editorMinimap: 0,
      editorFontSize: 'big',
      showIgnoredFolders: null
    })

    expect(settings.editorTheme).toBe('light')
    expect(settings.editorWordWrap).toBe(false)
    expect(settings.editorMinimap).toBe(true)
    expect(settings.editorFontSize).toBe(DEFAULT_EDITOR_FONT_SIZE)
    expect(settings.showIgnoredFolders).toBe(false)
  })

  it('clamps and rounds the editor font size', () => {
    expect(clampEditorFontSize(1)).toBe(MIN_EDITOR_FONT_SIZE)
    expect(clampEditorFontSize(500)).toBe(MAX_EDITOR_FONT_SIZE)
    expect(clampEditorFontSize(13.6)).toBe(14)
    expect(clampEditorFontSize(Number.NaN)).toBe(DEFAULT_EDITOR_FONT_SIZE)
    expect(sanitizeSettings({ editorFontSize: 4 }).editorFontSize).toBe(MIN_EDITOR_FONT_SIZE)
  })
})

describe('GitHub client ID setting', () => {
  it('defaults to null and stays null for missing or invalid values', () => {
    expect(createDefaultSettings().githubClientId).toBeNull()
    expect(sanitizeSettings({}).githubClientId).toBeNull()
    expect(sanitizeSettings({ githubClientId: '   ' }).githubClientId).toBeNull()
    expect(sanitizeSettings({ githubClientId: 'bad id with spaces' }).githubClientId).toBeNull()
    expect(sanitizeSettings({ githubClientId: 'abc' }).githubClientId).toBeNull()
    expect(sanitizeSettings({ githubClientId: 12345 }).githubClientId).toBeNull()
  })

  it('keeps a valid client ID and trims it', () => {
    expect(sanitizeSettings({ githubClientId: '  Ov23liAbCdEf12345678  ' }).githubClientId).toBe(
      'Ov23liAbCdEf12345678'
    )
    expect(normalizeGithubClientId('Iv23liExample_01')).toBe('Iv23liExample_01')
    expect(normalizeGithubClientId(null)).toBeNull()
  })
})
