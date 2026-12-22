import { describe, expect, it, vi } from 'vitest'
import { cancelActiveStream } from './stream-cleanup'

describe('useChat unmount cleanup', () => {
  it('cancels the active stream once and clears the ref', () => {
    const ref = { current: { requestId: 'request-123' } as { requestId: string } | null }
    const cancel = vi.fn(async () => undefined)

    const cancelled = cancelActiveStream(ref, cancel)

    expect(cancelled).toBe('request-123')
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith('request-123')
    expect(ref.current).toBeNull()

    // A second cleanup pass must not send a second cancel.
    expect(cancelActiveStream(ref, cancel)).toBeNull()
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('does nothing when no reply is streaming', () => {
    const ref = { current: null as { requestId: string } | null }
    const cancel = vi.fn(async () => undefined)

    expect(cancelActiveStream(ref, cancel)).toBeNull()
    expect(cancel).not.toHaveBeenCalled()
  })

  it('swallows a failed cancel so unmount cleanup does not throw', async () => {
    const ref = { current: { requestId: 'request-456' } as { requestId: string } | null }
    const cancel = vi.fn(async () => {
      throw new Error('window is gone')
    })

    expect(cancelActiveStream(ref, cancel)).toBe('request-456')
    await Promise.resolve()
    await Promise.resolve()
  })
})
