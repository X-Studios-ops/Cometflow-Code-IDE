import { splitModelName } from '@shared/models'

/** Displays a model name with its tag set apart, for example "qwen2.5-coder" ":7b". */
export function ModelLabel({ name }: { name: string }) {
  const { base, tag } = splitModelName(name)

  return (
    <span className="model-label">
      <span className="model-label__base">{base}</span>
      {tag && <span className="model-label__tag">:{tag}</span>}
    </span>
  )
}
