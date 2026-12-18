/** Removes Electron's IPC wrapper from errors so the UI can show a clear message. */
export function userMessageFromError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)

  const cleaned = raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim()

  return cleaned.length > 0 ? cleaned : 'Something went wrong. Try again.'
}
