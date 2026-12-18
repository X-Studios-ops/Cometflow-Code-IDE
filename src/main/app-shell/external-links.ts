import { shell } from 'electron'

/** Only web links may leave the app. Files, scripts, and custom schemes are refused. */
export function isSafeExternalUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Opens a web link in the user's default browser. */
export async function openExternalSafe(raw: string): Promise<void> {
  if (!isSafeExternalUrl(raw)) {
    throw new Error('Only http and https links can be opened.')
  }
  await shell.openExternal(raw)
}
