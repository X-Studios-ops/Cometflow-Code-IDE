/// <reference types="vite/client" />

import type { CometflowBridge } from '@shared/contracts'

declare global {
  interface Window {
    cometflow: CometflowBridge
  }
}

export {}
