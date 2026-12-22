/** Helpers for consistent focus handling and ARIA labels. */

/** Returns true when the element is focusable via keyboard. */
export function isFocusable(el: { tabIndex?: number; disabled?: boolean; hidden?: boolean } | null): boolean {
  if (!el) return false
  if (el.disabled || el.hidden) return false
  if (typeof el.tabIndex === 'number' && el.tabIndex < 0) return false
  return true
}

/** Builds an aria-label for an icon-only button from its action name. */
export function iconButtonLabel(action: string): string {
  const trimmed = action.trim()
  if (!trimmed) return ''
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}

/** Returns the next index in a list, wrapping around. */
export function nextFocusIndex(current: number, total: number, direction: 1 | -1): number {
  if (total <= 0) return 0
  const next = (current + direction + total) % total
  return next
}

/** Clamp a value into the reduced-motion friendly range: 0 when reduced motion. */
export function motionDuration(baseMs: number, reduced: boolean): number {
  return reduced ? 0 : baseMs
}
