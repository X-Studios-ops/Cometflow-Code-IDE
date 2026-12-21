import { describe, expect, it } from 'vitest'
import { mapFrameToLocation, toggleBreakpoint } from './debug'

describe('debug', () => {
  it('toggles breakpoint', () => {
    const breakpoints = toggleBreakpoint([], 'a.ts', 10)
    expect(breakpoints).toHaveLength(1)
    expect(toggleBreakpoint(breakpoints, 'a.ts', 10)).toHaveLength(0)
  })
  it('maps frame', () => {
    expect(mapFrameToLocation({ id: '1', name: 'main', sourcePath: 'a.ts', line: 2, column: 3 })).toEqual({ path: 'a.ts', line: 2, column: 3 })
  })
})