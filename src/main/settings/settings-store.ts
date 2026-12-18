import type { AppSettings } from '@shared/contracts'
import { createDefaultSettings, sanitizeSettings } from '@shared/settings'
import type { JsonFile } from '../storage/json-file'

/** Reads and writes settings.json in the folder chosen by the app shell. */
export class SettingsStore {
  private cache: AppSettings | null = null

  constructor(private readonly file: JsonFile) {}

  async get(): Promise<AppSettings> {
    if (this.cache) return { ...this.cache }

    const stored = await this.file.read()
    const settings = stored === undefined ? createDefaultSettings() : sanitizeSettings(stored)
    this.cache = settings
    return { ...settings }
  }

  async save(input: unknown): Promise<AppSettings> {
    const settings = sanitizeSettings(input)
    await this.file.write(settings)
    this.cache = settings
    return { ...settings }
  }
}
