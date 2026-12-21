export const DEFAULT_AUTOCOMPLETE_ENABLED = true
export const DEFAULT_AUTOCOMPLETE_MODEL = 'qwen2.5-coder:1.5b'
export const DEFAULT_AUTOCOMPLETE_MAX_CHARS = 256
export const MIN_AUTOCOMPLETE_MAX_CHARS = 32
export const MAX_AUTOCOMPLETE_MAX_CHARS = 1024
export const DEFAULT_AUTOCOMPLETE_PREFIX_CHARS = 2000
export const DEFAULT_AUTOCOMPLETE_SUFFIX_CHARS = 500
export const DEFAULT_AUTOCOMPLETE_DEBOUNCE_MS = 500

export interface AutocompleteContextOptions {
  prefixChars?: number
  suffixChars?: number
  language?: string
}

export interface AutocompleteContext {
  prefix: string
  suffix: string
  language: string | null
}

export function buildAutocompleteContext(
  content: string,
  cursorOffset: number,
  options: AutocompleteContextOptions = {}
): AutocompleteContext {
  const prefixChars =
    typeof options.prefixChars === 'number' && Number.isFinite(options.prefixChars) && options.prefixChars > 0
      ? Math.floor(options.prefixChars)
      : DEFAULT_AUTOCOMPLETE_PREFIX_CHARS
  const suffixChars =
    typeof options.suffixChars === 'number' && Number.isFinite(options.suffixChars) && options.suffixChars > 0
      ? Math.floor(options.suffixChars)
      : DEFAULT_AUTOCOMPLETE_SUFFIX_CHARS

  const safeOffset = Math.min(Math.max(0, Math.floor(cursorOffset)), content.length)

  const prefixStart = Math.max(0, safeOffset - prefixChars)
  const suffixEnd = Math.min(content.length, safeOffset + suffixChars)

  const language = typeof options.language === 'string' && options.language.trim().length > 0 ? options.language.trim() : null

  return {
    prefix: content.slice(prefixStart, safeOffset),
    suffix: content.slice(safeOffset, suffixEnd),
    language
  }
}

export function cleanAutocompleteSuggestion(raw: string, suffix: string, maxChars: number): string {
  const cap =
    typeof maxChars === 'number' && Number.isFinite(maxChars) && maxChars > 0
      ? Math.floor(maxChars)
      : DEFAULT_AUTOCOMPLETE_MAX_CHARS

  let result = typeof raw === 'string' ? raw : ''

  const blankMatch = result.search(/\n[ \t]*\n/)
  if (blankMatch !== -1) {
    result = result.slice(0, blankMatch)
  }

  if (suffix.length > 0) {
    const duplicateIndex = result.indexOf(suffix)
    if (duplicateIndex !== -1) {
      result = result.slice(0, duplicateIndex)
    }

    const maxOverlap = Math.min(result.length, suffix.length)
    for (let overlap = maxOverlap; overlap > 0; overlap -= 1) {
      if (result.endsWith(suffix.slice(0, overlap))) {
        result = result.slice(0, result.length - overlap)
        break
      }
    }
  }

  if (result.length > cap) {
    result = result.slice(0, cap)
  }

  return result.trim()
}

export function resolveAutocompleteModel(
  installedModels: readonly string[],
  settingsModel: string | null,
  selectedModel: string | null
): string | null {
  const installed = new Set(installedModels)

  if (typeof settingsModel === 'string' && settingsModel.trim().length > 0 && installed.has(settingsModel.trim())) {
    return settingsModel.trim()
  }

  if (installed.has(DEFAULT_AUTOCOMPLETE_MODEL)) {
    return DEFAULT_AUTOCOMPLETE_MODEL
  }

  const preferredPrefixes = ['qwen2.5-coder', 'starcoder2']
  for (const prefix of preferredPrefixes) {
    const match = installedModels.find((name) => name.toLowerCase().startsWith(prefix))
    if (match) return match
  }

  if (
    typeof selectedModel === 'string' &&
    selectedModel.trim().length > 0 &&
    !selectedModel.includes('::') &&
    installed.has(selectedModel.trim())
  ) {
    return selectedModel.trim()
  }

  if (installedModels.length > 0) {
    return installedModels[0] ?? null
  }

  return null
}

export function isAutocompleteAvailable(ollamaOnline: boolean, resolvedModel: string | null): boolean {
  return ollamaOnline && typeof resolvedModel === 'string' && resolvedModel.length > 0
}

export function autocompleteStatusReason(
  enabled: boolean,
  ollamaOnline: boolean,
  resolvedModel: string | null
): string {
  if (!enabled) return 'Autocomplete is turned off in settings.'
  if (!ollamaOnline) return 'Ollama is offline, so autocomplete is off.'
  if (!resolvedModel) return 'No autocomplete model is installed.'
  return `Autocomplete uses ${resolvedModel}.`
}

export function clampAutocompleteMaxChars(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_AUTOCOMPLETE_MAX_CHARS
  const rounded = Math.round(value)
  return Math.min(MAX_AUTOCOMPLETE_MAX_CHARS, Math.max(MIN_AUTOCOMPLETE_MAX_CHARS, rounded))
}
