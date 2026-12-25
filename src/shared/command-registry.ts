/** A single runnable command in the global command registry. */
export interface Command {
  id: string
  label: string
  shortcut?: string | null
  group?: string
  keywords?: string
  run: () => void | Promise<void>
}

/** A listener notified when the registered command set changes. */
export type CommandListener = (commands: Command[]) => void

/**
 * One registry that every action registers into. The command palette reads
 * `list()` and calls `run(id)` to execute a command.
 */
export class CommandRegistry {
  private readonly commands = new Map<string, Command>()
  private readonly listeners = new Set<CommandListener>()

  register(command: Command): () => void {
    this.commands.set(command.id, command)
    this.notify()
    return () => {
      if (this.commands.get(command.id) === command) {
        this.commands.delete(command.id)
        this.notify()
      }
    }
  }

  unregister(id: string): void {
    if (this.commands.delete(id)) this.notify()
  }

  list(): Command[] {
    return [...this.commands.values()]
  }

  find(id: string): Command | undefined {
    return this.commands.get(id)
  }

  async run(id: string): Promise<boolean> {
    const command = this.commands.get(id)
    if (!command) return false
    await command.run()
    return true
  }

  onChange(listener: CommandListener): () => void {
    this.listeners.add(listener)
    listener(this.list())
    return () => {
      this.listeners.delete(listener)
    }
  }

  private notify(): void {
    const snapshot = this.list()
    for (const listener of this.listeners) listener(snapshot)
  }
}

export function createCommandRegistry(): CommandRegistry {
  return new CommandRegistry()
}
