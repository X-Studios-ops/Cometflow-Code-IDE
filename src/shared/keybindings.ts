export interface Keybinding {
  command: string
  key: string
}

export const DEFAULT_KEYBINDINGS: Keybinding[] = [
  { command: 'save', key: 'Mod+S' },
  { command: 'closeTab', key: 'Mod+W' },
  { command: 'quickOpen', key: 'Mod+P' },
  { command: 'find', key: 'Mod+F' }
]

export function detectKeybindingConflicts(bindings: Keybinding[]): string[] {
  const seen = new Map<string, string>()
  const conflicts: string[] = []
  for (const binding of bindings) {
    const key = binding.key.trim().toLowerCase()
    const previous = seen.get(key)
    if (previous) conflicts.push(`${key}: ${previous}, ${binding.command}`)
    else seen.set(key, binding.command)
  }
  return conflicts
}