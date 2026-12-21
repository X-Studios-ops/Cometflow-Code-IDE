function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export interface ExtensionCommandContribution {
  id: string
  title: string
  keybinding?: string
}

export interface ExtensionManifest {
  id: string
  name: string
  version: string
  description: string
  main: string
  activationEvents?: string[]
  contributes?: {
    commands?: ExtensionCommandContribution[]
  }
}

export interface ExtensionRecord {
  id: string
  name: string
  version: string
  description: string
  main: string
  folderPath: string
  enabled: boolean
  error: string | null
  commands: ExtensionCommandContribution[]
}

export const EXTENSION_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/i

export function validateExtensionManifest(raw: unknown): {
  ok: true
  manifest: ExtensionManifest
} | {
  ok: false
  error: string
} {
  if (!isRecord(raw)) return { ok: false, error: 'Manifest must be a JSON object.' }

  const id = raw.id
  if (typeof id !== 'string' || !EXTENSION_ID_PATTERN.test(id.trim())) {
    return { ok: false, error: 'Manifest field "id" must be a non-empty slug.' }
  }
  const name = raw.name
  if (typeof name !== 'string' || name.trim().length === 0 || name.length > 80) {
    return { ok: false, error: 'Manifest field "name" is required.' }
  }
  const version = raw.version
  if (typeof version !== 'string' || version.trim().length === 0 || version.length > 40) {
    return { ok: false, error: 'Manifest field "version" is required.' }
  }
  const description = raw.description
  if (typeof description !== 'string' || description.length > 500) {
    return { ok: false, error: 'Manifest field "description" must be a string.' }
  }
  const main = raw.main
  if (typeof main !== 'string' || main.trim().length === 0 || main.length > 200) {
    return { ok: false, error: 'Manifest field "main" is required.' }
  }

  const activationEvents = Array.isArray(raw.activationEvents)
    ? raw.activationEvents.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : undefined

  let commands: ExtensionCommandContribution[] | undefined
  const contributes = raw.contributes
  if (contributes !== undefined) {
    if (!isRecord(contributes)) {
      return { ok: false, error: 'Manifest field "contributes" must be an object.' }
    }
    const rawCommands = contributes.commands
    if (rawCommands !== undefined) {
      if (!Array.isArray(rawCommands)) {
        return { ok: false, error: 'Manifest field "contributes.commands" must be an array.' }
      }
      const parsed: ExtensionCommandContribution[] = []
      for (const item of rawCommands) {
        if (!isRecord(item)) return { ok: false, error: 'Each contributed command must be an object.' }
        if (typeof item.id !== 'string' || item.id.trim().length === 0) {
          return { ok: false, error: 'Each contributed command needs an "id".' }
        }
        if (typeof item.title !== 'string' || item.title.trim().length === 0) {
          return { ok: false, error: 'Each contributed command needs a "title".' }
        }
        parsed.push({
          id: item.id.trim(),
          title: item.title.trim(),
          keybinding: typeof item.keybinding === 'string' ? item.keybinding.trim() : undefined
        })
      }
      commands = parsed
    }
  }

  return {
    ok: true,
    manifest: {
      id: id.trim(),
      name: name.trim(),
      version: version.trim(),
      description: description.trim(),
      main: main.trim(),
      activationEvents,
      contributes: commands ? { commands } : undefined
    }
  }
}

export function mergeExtensionCommands(
  base: { id: string; label: string }[],
  extensions: { extensionId: string; id: string; title: string }[]
): { id: string; label: string; group: string }[] {
  const result = base.map((item) => ({ id: item.id, label: item.label, group: 'Built-in' }))
  for (const extension of extensions) {
    result.push({
      id: `ext:${extension.extensionId}:${extension.id}`,
      label: extension.title,
      group: 'Extension'
    })
  }
  return result
}
