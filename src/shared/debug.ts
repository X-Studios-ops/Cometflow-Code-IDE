export interface Breakpoint {
  id: string
  path: string
  line: number
  enabled: boolean
  condition?: string
}

export interface DebugFrame {
  id: string
  name: string
  sourcePath: string | null
  line: number
  column: number
}

export function toggleBreakpoint(breakpoints: Breakpoint[], path: string, line: number): Breakpoint[] {
  const existing = breakpoints.find((item) => item.path === path && item.line === line)
  if (existing) return breakpoints.filter((item) => item !== existing)
  return [...breakpoints, { id: `${path}:${line}`, path, line, enabled: true }]
}

export function setBreakpointEnabled(breakpoints: Breakpoint[], id: string, enabled: boolean): Breakpoint[] {
  return breakpoints.map((item) => (item.id === id ? { ...item, enabled } : item))
}

export function setBreakpointCondition(breakpoints: Breakpoint[], id: string, condition: string): Breakpoint[] {
  return breakpoints.map((item) => (item.id === id ? { ...item, condition } : item))
}

export function mapFrameToLocation(frame: DebugFrame): { path: string; line: number; column: number } | null {
  if (!frame.sourcePath) return null
  return { path: frame.sourcePath, line: frame.line, column: frame.column }
}