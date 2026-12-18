/**
 * On Windows the native title bar is hidden and the window controls are drawn
 * by Electron's titleBarOverlay. This strip gives the window a drag area.
 * Other systems keep their native title bar, so nothing is rendered there.
 */
export function TitleBar() {
  if (window.cometflow.platform !== 'win32') return null

  return (
    <div className="window-titlebar" aria-hidden="true">
      <span className="window-titlebar__title">Cometflow IDE</span>
    </div>
  )
}
