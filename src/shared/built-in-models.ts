import type { ApiKeyProvider } from '@shared/contracts'

export type BuiltInModelTier = 'Free' | 'Free tier (has limits)' | 'Paid'

export interface BuiltInModel {
  /** Provider id, for example "openrouter" or "gemini". */
  provider: ApiKeyProvider
  /** Model id used by the provider, for example "google/gemma-4-31b-it:free". */
  id: string
  /** Short display name. */
  label: string
  /** Cost tier label shown as a badge in the model picker. */
  tier: BuiltInModelTier
  /** Plain-language note about access and limits. */
  description: string
  /** True when the entry needs that provider's own free API key. */
  requiresApiKey: boolean
  /** True when the entry is subject to the provider's free-tier rate limits. */
  rateLimited: boolean
}

const OPENROUTER_FREE_NOTE =
  'Free OpenRouter model. Needs your own free OpenRouter API key. Free tiers have rate limits.'

const GEMINI_FREE_NOTE =
  'Free Google Gemini tier model. Needs your own free Google AI Studio API key. Free tiers have rate limits.'

export const BUILT_IN_MODELS: readonly BuiltInModel[] = [
  // OpenRouter zero-cost models (ids ending in :free), verified against
  // https://openrouter.ai/api/v1/models on 2026-12-26.
  { provider: 'openrouter', id: 'prime-intellect/intellect-4:free', label: 'Prime Intellect Intellect 4 (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: '~recursive/flint-latest:free', label: 'Recursive Flint Latest (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'recursive/flint-v1.1:free', label: 'Recursive Flint v1.1 (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'scaledown/toolcall:free', label: 'Scaledown ToolCall (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'liquid/lfm-3-1.7b:free', label: 'Liquid LFM 3 1.7B (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'particle-ai/particle-1:free', label: 'Particle AI Particle 1 (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'nvidia/nemotron-3.5-super-vl:free', label: 'NVIDIA Nemotron 3.5 Super VL (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: '~z-ai/glm-latest:free', label: 'Z.AI GLM Latest (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'z-ai/glm-5.3:free', label: 'Z.AI GLM 5.3 (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'nvidia/nemotron-3.5-lightning:free', label: 'NVIDIA Nemotron 3.5 Lightning (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'NVIDIA Nemotron 3 Ultra 550B (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', label: 'NVIDIA Nemotron 3 Nano Omni 30B (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'google/gemma-4-26b-a4b-it:free', label: 'Google Gemma 4 26B (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'openrouter', id: 'google/gemma-4-31b-it:free', label: 'Google Gemma 4 31B (free)', tier: 'Free', description: OPENROUTER_FREE_NOTE, requiresApiKey: true, rateLimited: true },

  // Google AI Studio free-tier Gemini models, verified against
  // https://ai.google.dev/gemini-api/docs/pricing on 2026-12-26.
  { provider: 'gemini', id: 'gemini-helium', label: 'Gemini Helium (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'gemini', id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'gemini', id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'gemini', id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'gemini', id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'gemini', id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'gemini', id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true },
  { provider: 'gemini', id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (free tier)', tier: 'Free tier (has limits)', description: GEMINI_FREE_NOTE, requiresApiKey: true, rateLimited: true }
]

export const FREE_BUILT_IN_MODELS: readonly BuiltInModel[] = BUILT_IN_MODELS.filter(
  (model) => model.tier === 'Free' || model.tier === 'Free tier (has limits)'
)

export function isFreeTier(tier: BuiltInModelTier): boolean {
  return tier === 'Free' || tier === 'Free tier (has limits)'
}

export function tierBadge(tier: BuiltInModelTier): string {
  return tier
}

export function badgeForTier(tier: BuiltInModelTier): string {
  return tier
}

export function getTierBadge(tier: BuiltInModelTier): string {
  return tier
}

export function tierBadgeLabel(tier: BuiltInModelTier): string {
  return tier
}

export const TIER_BADGES: Record<BuiltInModelTier, string> = {
  Free: 'Free',
  'Free tier (has limits)': 'Free tier (has limits)',
  Paid: 'Paid'
}

export const TIER_BADGE: Record<BuiltInModelTier, string> = TIER_BADGES

export function tierBadgeClass(tier: BuiltInModelTier): string {
  if (tier === 'Free') return 'model-tier-badge--free'
  if (tier === 'Free tier (has limits)') return 'model-tier-badge--free-tier'
  return 'model-tier-badge--paid'
}

// Backwards/alias-friendly exports.
export const BUILTIN_MODELS = BUILT_IN_MODELS
export const BUILT_IN_MODEL_LIST = BUILT_IN_MODELS
export const FREE_MODELS = FREE_BUILT_IN_MODELS
export const FREE_MODEL_LIST = FREE_BUILT_IN_MODELS
export const CLOUD_MODELS = BUILT_IN_MODELS
export const CLOUD_MODEL_LIST = BUILT_IN_MODELS
export const MODEL_LIST = BUILT_IN_MODELS
export const MODELS = BUILT_IN_MODELS
export const FREE_MODEL_CATALOGUE = FREE_BUILT_IN_MODELS
export const CLOUD_MODEL_CATALOGUE = BUILT_IN_MODELS
export type BuiltInModelEntry = BuiltInModel
export type CloudModelEntry = BuiltInModel
export type FreeModel = BuiltInModel
export type ModelEntry = BuiltInModel
export type ModelTier = BuiltInModelTier
export type TierLabel = BuiltInModelTier
export type ModelTierLabel = BuiltInModelTier