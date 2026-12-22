import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { SenderTerminals, type DestroyableSender } from './sender-terminals'

class FakeSender implements DestroyableSender {
  private readonly emitter = new EventEmitter()

  constructor(readonly id: number) {}

  once(event: 'destroyed', listener: () => void): void {
    this.emitter.once(event, listener)
  }

  removeListener(event: 'destroyed', listener: () => void): void {
    this.emitter.removeListener(event, listener)
  }

  listenerCount(event: 'destroyed'): number {
    return this.emitter.listenerCount(event)
  }

  destroy(): void {
    this.emitter.emit('destroyed')
  }
}

describe('SenderTerminals window-destroy cleanup', () => {
  it('stops every terminal of a destroyed window and removes the listener', () => {
    const terminalService = { kill: vi.fn() }
    const terminals = new SenderTerminals(terminalService)
    const sender = new FakeSender(7)

    terminals.add(sender, 'term-1')
    terminals.add(sender, 'term-2')
    expect(sender.listenerCount('destroyed')).toBe(1)

    sender.destroy()

    expect(terminalService.kill).toHaveBeenCalledTimes(2)
    expect(terminalService.kill).toHaveBeenCalledWith('term-1')
    expect(terminalService.kill).toHaveBeenCalledWith('term-2')
    expect(sender.listenerCount('destroyed')).toBe(0)

    // A later destroy event does not stop the terminals again.
    sender.destroy()
    expect(terminalService.kill).toHaveBeenCalledTimes(2)
  })

  it('removes the listener when the last terminal exits on its own', () => {
    const terminalService = { kill: vi.fn() }
    const terminals = new SenderTerminals(terminalService)
    const sender = new FakeSender(8)

    terminals.add(sender, 'term-a')
    terminals.add(sender, 'term-b')
    terminals.remove(sender.id, 'term-a')
    expect(sender.listenerCount('destroyed')).toBe(1)
    terminals.remove(sender.id, 'term-b')
    expect(sender.listenerCount('destroyed')).toBe(0)

    sender.destroy()
    expect(terminalService.kill).not.toHaveBeenCalled()
  })

  it('keeps windows independent and clears listeners on shutdown', () => {
    const terminalService = { kill: vi.fn() }
    const terminals = new SenderTerminals(terminalService)
    const first = new FakeSender(1)
    const second = new FakeSender(2)

    terminals.add(first, 'first-term')
    terminals.add(second, 'second-term')

    first.destroy()
    expect(terminalService.kill).toHaveBeenCalledTimes(1)
    expect(terminalService.kill).toHaveBeenCalledWith('first-term')
    expect(second.listenerCount('destroyed')).toBe(1)

    terminals.clear()
    expect(second.listenerCount('destroyed')).toBe(0)
    second.destroy()
    expect(terminalService.kill).toHaveBeenCalledTimes(1)
  })
})
