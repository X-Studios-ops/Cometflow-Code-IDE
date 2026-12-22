import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NodeDebugAdapter, type DebugProcess, type DebugSocket } from './debug-adapters'

function makeChild(): { child: DebugProcess; stdout: EventEmitter; kill: ReturnType<typeof vi.fn> } {
  const events = new EventEmitter()
  const stdout = new EventEmitter()
  const stderr = new EventEmitter()
  const kill = vi.fn()
  const child = Object.assign(events, { stdout, stderr, kill }) as unknown as DebugProcess
  return { child, stdout, kill }
}

function makeSocket(): { socket: DebugSocket; close: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> } {
  const close = vi.fn()
  const send = vi.fn()
  const socket: DebugSocket = {
    onopen: null,
    onerror: null,
    onmessage: null,
    close,
    send
  }
  return { socket, close, send }
}

const INSPECTOR_LINE = 'Debugger listening on ws://127.0.0.1:9229/11111111-2222-3333-4444-555555555555\n'

describe('NodeDebugAdapter timeout cleanup', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('clears the timer and stops the child when the inspector URL times out', async () => {
    vi.useFakeTimers()
    const { child, kill } = makeChild()
    const connectSocket = vi.fn()
    const adapter = new NodeDebugAdapter({
      spawnProcess: () => child,
      connectSocket,
      startTimeoutMs: 1_000
    })

    const pending = adapter.start({ program: 'app.js' }, () => undefined)
    const assertion = expect(pending).rejects.toThrow('Timed out waiting for the Node inspector URL.')
    await vi.advanceTimersByTimeAsync(1_000)

    await assertion
    expect(kill).toHaveBeenCalledTimes(1)
    expect(connectSocket).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears the timer, child, and pending wait when the adapter stops', async () => {
    vi.useFakeTimers()
    const { child, kill } = makeChild()
    const adapter = new NodeDebugAdapter({
      spawnProcess: () => child,
      connectSocket: () => makeSocket().socket,
      startTimeoutMs: 1_000
    })

    const pending = adapter.start({ program: 'app.js' }, () => undefined)
    const assertion = expect(pending).rejects.toThrow('Debug session stopped.')
    await vi.advanceTimersByTimeAsync(100)
    await adapter.stop()

    await assertion
    expect(kill).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)

    // The cancelled timer must not fire later and kill the child again.
    await vi.advanceTimersByTimeAsync(5_000)
    expect(kill).toHaveBeenCalledTimes(1)
  })

  it('closes the socket and clears the timer when the socket connect times out', async () => {
    vi.useFakeTimers()
    const { child, stdout, kill } = makeChild()
    const { socket, close } = makeSocket()
    const adapter = new NodeDebugAdapter({
      spawnProcess: () => child,
      connectSocket: () => socket,
      startTimeoutMs: 1_000
    })

    const pending = adapter.start({ program: 'app.js' }, () => undefined)
    const assertion = expect(pending).rejects.toThrow('Timed out connecting to the Node inspector.')
    stdout.emit('data', Buffer.from(INSPECTOR_LINE))
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(1_000)

    await assertion
    expect(close).toHaveBeenCalledTimes(1)
    expect(socket.onopen).toBeNull()
    expect(socket.onerror).toBeNull()
    expect(socket.onmessage).toBeNull()
    expect(kill).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears the socket handlers, socket, child, and timer on stop', async () => {
    vi.useFakeTimers()
    const { child, stdout, kill } = makeChild()
    const { socket, close, send } = makeSocket()
    const adapter = new NodeDebugAdapter({
      spawnProcess: () => child,
      connectSocket: () => socket,
      startTimeoutMs: 1_000
    })

    const started = adapter.start({ program: 'app.js' }, () => undefined)
    stdout.emit('data', Buffer.from(INSPECTOR_LINE))
    await vi.advanceTimersByTimeAsync(0)
    socket.onopen?.()
    await started

    expect(send).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)

    await adapter.stop()
    expect(close).toHaveBeenCalledTimes(1)
    expect(socket.onopen).toBeNull()
    expect(socket.onerror).toBeNull()
    expect(socket.onmessage).toBeNull()
    expect(kill).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)

    await adapter.stop()
    expect(close).toHaveBeenCalledTimes(1)
    expect(kill).toHaveBeenCalledTimes(1)
  })
})
