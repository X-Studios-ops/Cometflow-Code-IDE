import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@renderer/app-shell/app.css'
import '@renderer/ui/design-system.css'
import { App } from '@renderer/app-shell/App'

const container = document.getElementById('root')
if (!container) throw new Error('Root element was not found.')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
)
