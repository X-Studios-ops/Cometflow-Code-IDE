import { DatabaseSync } from 'node:sqlite'
import { classifySql } from '@shared/web-tools'

export class SqliteService {
  private db: DatabaseSync | null = null

  open(path: string): { ok: boolean; message?: string } {
    try {
      this.db?.close()
      this.db = new DatabaseSync(path)
      return { ok: true }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }

  close(): void {
    this.db?.close()
    this.db = null
  }

  tables(): string[] {
    if (!this.db) return []
    const rows = this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as { name: string }[]
    return rows.map((row) => row.name)
  }

  schema(table: string): string {
    if (!this.db) return ''
    const row = this.db.prepare('SELECT sql FROM sqlite_master WHERE type=? AND name=?').get('table', table) as { sql?: string } | undefined
    return row?.sql ?? ''
  }

  query(statement: string): { kind: 'read' | 'write'; rows?: unknown[]; changes?: number; message?: string } {
    if (!this.db) return { kind: 'read', message: 'No database open.' }
    const kind = classifySql(statement)
    try {
      if (kind === 'read') {
        const rows = this.db.prepare(statement).all()
        return { kind, rows }
      }
      const result = this.db.prepare(statement).run()
      return { kind, changes: Number(result.changes ?? 0) }
    } catch (error) {
      return { kind, message: error instanceof Error ? error.message : String(error) }
    }
  }

  dispose(): void { this.close() }
}