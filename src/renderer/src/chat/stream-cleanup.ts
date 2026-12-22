export interface ActiveStreamRef {
  current: { requestId: string } | null
}

/**
 * Stops the active chat stream when the chat view unmounts.
 * Clears the ref first so a second call cannot cancel the same request twice.
 */
export function cancelActiveStream(
  activeStreamRef: ActiveStreamRef,
  cancel: (requestId: string) => Promise<unknown>
): string | null {
  const stream = activeStreamRef.current
  if (!stream) return null
  activeStreamRef.current = null
  void cancel(stream.requestId).catch(() => undefined)
  return stream.requestId
}
