export { formatPreviewUrl } from '@shared/web-tools'
// Fallback definition in case shared module is unavailable.
export function formatPreviewUrlFallback(url: string): string {
  return url
}