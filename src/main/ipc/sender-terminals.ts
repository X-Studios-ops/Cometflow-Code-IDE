export interface DestroyableSender {
  id: number
  once(event: 'destroyed', listener: () => void): unknown
  removeListener(event: 'destroyed', listener: () => void): unknown
}

export interface TerminalKiller {
  kill(id: string): unknown
}

interface OwnedTerminals {
  sender: DestroyableSender
  terminals: Set<string>
  onDestroyed: () => void
}

/**
 * Tracks which terminals belong to each renderer and stops them when that
 * window is destroyed. One destroy listener exists per sender while it owns
 * at least one terminal.
 */
export class SenderTerminals {
  private owned = new Map<number, OwnedTerminals>()

  constructor(private readonly terminalService: TerminalKiller) {}

  add(sender: DestroyableSender, terminalId: string): void {
    let entry = this.owned.get(sender.id)
    if (!entry) {
      const terminals = new Set<string>()
      const onDestroyed = (): void => {
        for (const id of [...terminals]) this.terminalService.kill(id)
        sender.removeListener('destroyed', onDestroyed)
        this.owned.delete(sender.id)
      }
      entry = { sender, terminals, onDestroyed }
      this.owned.set(sender.id, entry)
      sender.once('destroyed', onDestroyed)
    }
    entry.terminals.add(terminalId)
  }

  /** Call when a terminal exits on its own. */
  remove(senderId: number, terminalId: string): void {
    const entry = this.owned.get(senderId)
    if (!entry) return
    entry.terminals.delete(terminalId)
    if (entry.terminals.size > 0) return
    entry.sender.removeListener('destroyed', entry.onDestroyed)
    this.owned.delete(senderId)
  }

  /** Removes all destroy listeners and tracked ids without killing terminals. */
  clear(): void {
    for (const entry of this.owned.values()) {
      entry.sender.removeListener('destroyed', entry.onDestroyed)
    }
    this.owned.clear()
  }
}
