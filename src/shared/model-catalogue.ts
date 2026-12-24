import type { RamTier } from './ram'

export type ModelCategory = 'coding' | 'underrated'

export type CatalogueFilter = 'all' | 'coding' | 'underrated' | 'installed'

export interface CatalogueModel {
  /** Ollama tag to pull, for example `qwen2.5-coder:7b`. */
  tag: string
  /** Short display name. */
  label: string
  /** One-line description shown in the card. */
  description: string
  /** Approximate download size in bytes. */
  sizeBytes: number
  /** Minimum RAM in bytes that the model needs. */
  ramBytes: number
  tier: RamTier
  /** True for the picks that are easy to overlook. */
  underrated: boolean
  /** Primary category. Every entry here is a coding model. */
  category: ModelCategory
}

const GB = 1024 * 1024 * 1024

/** Curated, free, local coding models grouped by the RAM they need. */
export const MODEL_CATALOGUE: readonly CatalogueModel[] = [
  // Light: 4-8 GB RAM
  { tag: 'qwen2.5-coder:1.5b', label: 'Qwen 2.5 Coder 1.5B', description: 'Small and fast; good for autocomplete on modest hardware.', sizeBytes: 1.0 * GB, ramBytes: 4 * GB, tier: 'light', underrated: false, category: 'coding' },
  { tag: 'qwen2.5-coder:3b', label: 'Qwen 2.5 Coder 3B', description: 'A good default for laptops with 8 GB RAM.', sizeBytes: 2.0 * GB, ramBytes: 4 * GB, tier: 'light', underrated: false, category: 'coding' },
  { tag: 'codegemma:2b', label: 'CodeGemma 2B', description: 'Google code model, small footprint.', sizeBytes: 1.6 * GB, ramBytes: 4 * GB, tier: 'light', underrated: false, category: 'coding' },
  { tag: 'yi-coder:1.5b', label: 'Yi-Coder 1.5B', description: 'Underrated: strong code completion for its size.', sizeBytes: 0.9 * GB, ramBytes: 4 * GB, tier: 'light', underrated: true, category: 'underrated' },
  { tag: 'granite-code:3b', label: 'Granite Code 3B', description: 'Underrated: IBM code model, solid on small hardware.', sizeBytes: 2.0 * GB, ramBytes: 4 * GB, tier: 'light', underrated: true, category: 'underrated' },
  { tag: 'qwen2.5-coder:0.5b', label: 'Qwen 2.5 Coder 0.5B', description: 'Tiny and very fast; good for quick edits on low-end laptops.', sizeBytes: 0.4 * GB, ramBytes: 4 * GB, tier: 'light', underrated: false, category: 'coding' },
  { tag: 'llama3.2:3b', label: 'Llama 3.2 3B', description: 'Small general model from Meta; fast on modest hardware.', sizeBytes: 2.0 * GB, ramBytes: 4 * GB, tier: 'light', underrated: false, category: 'coding' },
  { tag: 'starcoder2:3b', label: 'StarCoder 2 3B', description: 'Underrated: code completion and fill-in model for small machines.', sizeBytes: 1.7 * GB, ramBytes: 4 * GB, tier: 'light', underrated: true, category: 'underrated' },

  // Medium: 8-16 GB RAM
  { tag: 'qwen2.5-coder:7b', label: 'Qwen 2.5 Coder 7B', description: 'Strong general coding model for 8-16 GB machines.', sizeBytes: 4.7 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: false, category: 'coding' },
  { tag: 'deepseek-coder:6.7b', label: 'DeepSeek Coder 6.7B', description: 'Fast and capable everyday coding model.', sizeBytes: 3.8 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: false, category: 'coding' },
  { tag: 'yi-coder:9b', label: 'Yi-Coder 9B', description: 'Underrated: beats larger models on many code tasks.', sizeBytes: 5.2 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: true, category: 'underrated' },
  { tag: 'codegemma:7b', label: 'CodeGemma 7B', description: 'Google code model at medium size.', sizeBytes: 5.0 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: false, category: 'coding' },
  { tag: 'qwen3:8b', label: 'Qwen 3 8B', description: 'General model with strong coding and reasoning.', sizeBytes: 5.2 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: false, category: 'coding' },
  { tag: 'glm4:9b', label: 'GLM-4 9B', description: 'Underrated: strong multilingual code model.', sizeBytes: 5.5 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: true, category: 'underrated' },
  { tag: 'gemma3:4b', label: 'Gemma 3 4B', description: 'Google small model with strong general reasoning.', sizeBytes: 3.4 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: false, category: 'coding' },
  { tag: 'qwen3:4b', label: 'Qwen 3 4B', description: 'Compact reasoning model with good coding skills.', sizeBytes: 2.5 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: false, category: 'coding' },
  { tag: 'phi4-mini', label: 'Phi-4 Mini', description: 'Underrated: tiny model with strong reasoning and tool calling.', sizeBytes: 2.5 * GB, ramBytes: 8 * GB, tier: 'medium', underrated: true, category: 'underrated' },

  // Heavy: 16 GB+ RAM
  { tag: 'qwen2.5-coder:14b', label: 'Qwen 2.5 Coder 14B', description: 'High quality local coding on 16 GB+ machines.', sizeBytes: 9.0 * GB, ramBytes: 16 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'qwen2.5-coder:32b', label: 'Qwen 2.5 Coder 32B', description: 'Top local coder; needs 32 GB RAM.', sizeBytes: 20.0 * GB, ramBytes: 32 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'deepseek-coder-v2:16b', label: 'DeepSeek Coder V2 16B', description: 'Mixture-of-experts code model.', sizeBytes: 9.0 * GB, ramBytes: 16 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'devstral:24b', label: 'Devstral 24B', description: 'Underrated: Mistral coding agent model.', sizeBytes: 14.0 * GB, ramBytes: 24 * GB, tier: 'heavy', underrated: true, category: 'underrated' },
  { tag: 'codestral:22b', label: 'Codestral 22B', description: 'Mistral code completion model.', sizeBytes: 13.0 * GB, ramBytes: 16 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'granite-code:20b', label: 'Granite Code 20B', description: 'IBM code model at larger size.', sizeBytes: 12.0 * GB, ramBytes: 16 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'starcoder2:7b', label: 'StarCoder 2 7B', description: 'BigCode model, useful for infill.', sizeBytes: 4.0 * GB, ramBytes: 8 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'qwen3-coder:30b', label: 'Qwen3 Coder 30B', description: 'Alibaba agentic coding model with a 256K context window.', sizeBytes: 19.0 * GB, ramBytes: 32 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'gpt-oss:20b', label: 'GPT-OSS 20B', description: 'OpenAI open-weight model with strong reasoning for 16 GB+ machines.', sizeBytes: 14.0 * GB, ramBytes: 16 * GB, tier: 'heavy', underrated: false, category: 'coding' },
  { tag: 'glm-4.7-flash:q4_K_M', label: 'GLM-4.7 Flash', description: 'Underrated: fast 30B mixture-of-experts model with a 198K context window.', sizeBytes: 19.0 * GB, ramBytes: 32 * GB, tier: 'heavy', underrated: true, category: 'underrated' },
  { tag: 'mistral-small:24b', label: 'Mistral Small 24B', description: 'Mistral model for everyday coding and chat.', sizeBytes: 14.0 * GB, ramBytes: 24 * GB, tier: 'heavy', underrated: false, category: 'coding' }
]

export function groupCatalogueByTier(entries: readonly CatalogueModel[]): Record<RamTier, CatalogueModel[]> {
  const groups: Record<RamTier, CatalogueModel[]> = { light: [], medium: [], heavy: [] }
  for (const entry of entries) groups[entry.tier].push(entry)
  return groups
}

export function filterCatalogue(
  entries: readonly CatalogueModel[],
  installed: ReadonlySet<string>,
  options: { query?: string; filter?: CatalogueFilter }
): CatalogueModel[] {
  const query = (options.query ?? '').trim().toLowerCase()
  const filter = options.filter ?? 'all'
  return entries.filter((entry) => {
    if (query.length > 0 && !entry.tag.toLowerCase().includes(query) && !entry.label.toLowerCase().includes(query)) {
      return false
    }
    if (filter === 'coding' && entry.category !== 'coding') return false
    if (filter === 'underrated' && !entry.underrated) return false
    if (filter === 'installed' && !installed.has(entry.tag)) return false
    return true
  })
}

