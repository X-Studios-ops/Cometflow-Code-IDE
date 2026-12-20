/**
 * Pure helpers for the Packages panel: package name checks, pip list and
 * package.json parsing, command lines for pip and npm, and the honest
 * "tool missing" messages with install links.
 */

export type PackageEcosystem = 'python' | 'node'
export type PackageAction = 'install' | 'uninstall' | 'upgrade'

export interface PackageInfo {
  name: string
  version: string
  ecosystem: PackageEcosystem
}

export interface EcosystemStatus {
  ecosystem: PackageEcosystem
  /** True when pip (python) or npm (node) could be run. */
  available: boolean
  manager: 'pip' | 'npm'
  packages: PackageInfo[]
  /** Clear reason when the tool is missing or the list failed. */
  error: string | null
  helpText: string
  helpUrl: string
  /** Extra note, for example that package.json is missing in the open folder. */
  note: string | null
}

export interface PackagesListing {
  python: EcosystemStatus
  node: EcosystemStatus
  projectName: string | null
}

export interface PackageJobRequest {
  ecosystem: PackageEcosystem
  action: PackageAction
  name: string
}

export type PackageJobPayload =
  | { type: 'started'; message: string }
  | { type: 'output'; stream: 'stdout' | 'stderr'; text: string }
  | { type: 'done'; ok: boolean; message: string }

export type PackageJobEvent = PackageJobPayload & { jobId: string }

export const PYTHON_HELP = {
  missing: {
    text: 'Python and pip were not found on this computer. Install Python from python.org and tick "Add python.exe to PATH" on Windows, then refresh.',
    url: 'https://www.python.org/downloads/'
  },
  pip: {
    text: 'Python was found, but pip is missing. Run "python -m ensurepip --upgrade", or reinstall Python with pip included, then refresh.',
    url: 'https://pip.pypa.io/en/stable/installation/'
  }
} as const

export const NODE_HELP = {
  missing: {
    text: 'Node.js and npm were not found on this computer. Install Node.js from nodejs.org, then refresh.',
    url: 'https://nodejs.org/en/download'
  }
} as const

export const MAX_PACKAGE_NAME_LENGTH = 214

// PyPI names: letters, digits, and . _ - with an alphanumeric start and end.
const PYTHON_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,212}[A-Za-z0-9])?$/
// npm names: optional @scope/, then a name with no leading dot or underscore.
const NODE_NAME = /^(?:@[a-z0-9][a-z0-9._-]{0,63}\/)?[a-z0-9][a-z0-9._-]{0,99}$/i

/** Returns an error message when the package name is not safe to pass to pip or npm. */
export function validatePackageName(ecosystem: PackageEcosystem, raw: string): string | null {
  const name = raw.trim()
  if (name.length === 0) return 'Enter a package name.'
  if (name.length > MAX_PACKAGE_NAME_LENGTH) return 'The package name is too long.'
  if (name.startsWith('-')) return 'A package name cannot start with a dash.'
  if (name.includes('..')) return 'The package name is not valid.'
  const pattern = ecosystem === 'python' ? PYTHON_NAME : NODE_NAME
  if (!pattern.test(name)) {
    return ecosystem === 'python'
      ? 'That is not a valid Python package name. Use letters, digits, dots, dashes, and underscores.'
      : 'That is not a valid npm package name. Use lowercase letters, digits, dots, dashes, and underscores (an @scope/name is allowed).'
  }
  return null
}

interface RecordLike {
  [key: string]: unknown
}

function isRecord(value: unknown): value is RecordLike {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Parses the JSON printed by `pip list --format=json`. */
export function parsePipListJson(text: string): { packages: PackageInfo[]; error: string | null } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { packages: [], error: 'pip returned a list that could not be read.' }
  }
  if (!Array.isArray(data)) {
    return { packages: [], error: 'pip returned a list that could not be read.' }
  }

  const packages: PackageInfo[] = []
  for (const item of data) {
    if (!isRecord(item)) continue
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const version = typeof item.version === 'string' ? item.version.trim() : ''
    if (name.length === 0) continue
    packages.push({ name, version: version.length > 0 ? version : 'unknown', ecosystem: 'python' })
  }
  packages.sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }))
  return { packages, error: null }
}

/** Reads dependencies and devDependencies from a package.json text. */
export function parsePackageJsonDependencies(text: string): { packages: PackageInfo[]; error: string | null } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { packages: [], error: 'package.json could not be read. Check that it is valid JSON.' }
  }
  if (!isRecord(data)) {
    return { packages: [], error: 'package.json could not be read. Check that it is valid JSON.' }
  }

  const seen = new Map<string, PackageInfo>()
  const addGroup = (group: unknown): void => {
    if (!isRecord(group)) return
    for (const [name, version] of Object.entries(group)) {
      if (seen.has(name)) continue
      if (typeof version !== 'string') continue
      const cleanName = name.trim()
      if (cleanName.length === 0) continue
      seen.set(cleanName, { name: cleanName, version: version.trim() || 'unknown', ecosystem: 'node' })
    }
  }
  addGroup(data.dependencies)
  addGroup(data.devDependencies)

  const packages = Array.from(seen.values()).sort((left, right) =>
    left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
  )
  return { packages, error: null }
}

/** Builds the command and arguments for one pip or npm action. */
export function buildPackageCommand(
  ecosystem: PackageEcosystem,
  action: PackageAction,
  name: string,
  platform: string,
  pythonCommand?: string
): { command: string; args: string[] } {
  if (ecosystem === 'python') {
    const command = pythonCommand ?? (platform === 'win32' ? 'python' : 'python3')
    if (action === 'uninstall') return { command, args: ['-m', 'pip', 'uninstall', '-y', name] }
    if (action === 'upgrade') return { command, args: ['-m', 'pip', 'install', '--upgrade', name] }
    return { command, args: ['-m', 'pip', 'install', name] }
  }

  const command = platform === 'win32' ? 'npm.cmd' : 'npm'
  if (action === 'uninstall') return { command, args: ['uninstall', name] }
  if (action === 'upgrade') return { command, args: ['install', `${name}@latest`] }
  return { command, args: ['install', name] }
}

/** Short past-tense wording for a finished job, for example "Installed rich". */
export function packageActionDone(action: PackageAction, name: string): string {
  if (action === 'uninstall') return `Uninstalled ${name}.`
  if (action === 'upgrade') return `Upgraded ${name}.`
  return `Installed ${name}.`
}

/** Short present-tense wording for a running job, for example "Installing rich…". */
export function packageActionRunning(action: PackageAction, name: string): string {
  if (action === 'uninstall') return `Uninstalling ${name}…`
  if (action === 'upgrade') return `Upgrading ${name}…`
  return `Installing ${name}…`
}
