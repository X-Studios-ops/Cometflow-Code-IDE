import { normalizeGithubClientId } from './settings'

/**
 * Public client ID of Cometflow's GitHub OAuth app (device flow enabled, no
 * client secret). A client ID is public, like an app name. It lets Connect
 * GitHub work out of the box; COMETFLOW_GITHUB_CLIENT_ID or a saved client ID
 * in settings override it.
 */
export const DEFAULT_GITHUB_CLIENT_ID = 'Ov23lidKdXlZn6oTCYlj'

export type GitHubClientSource = 'environment' | 'settings' | 'default'

export interface GitHubClientResolution {
  clientId: string
  source: GitHubClientSource
}

/**
 * Picks the GitHub OAuth client ID: environment first, then the value saved
 * in settings, then the built-in default.
 */
export function resolveGithubClientId(input: {
  env?: string | null
  settings?: string | null
}): GitHubClientResolution {
  const fromEnv = normalizeGithubClientId(input.env)
  if (fromEnv) return { clientId: fromEnv, source: 'environment' }

  const fromSettings = normalizeGithubClientId(input.settings)
  if (fromSettings) return { clientId: fromSettings, source: 'settings' }

  return { clientId: DEFAULT_GITHUB_CLIENT_ID, source: 'default' }
}
