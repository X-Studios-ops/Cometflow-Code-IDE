import { existsSync, readFileSync } from 'node:fs'
import { posix, win32, type PlatformPath } from 'node:path'

export type LspLanguage = 'typescript' | 'python'

export interface LanguageServerLaunch {
  /** Executable passed to spawn(). This is never a shell command string. */
  command: string
  /** Full argument list passed to spawn(). */
  args: string[]
  /** Extra environment values merged over process.env. */
  env?: Record<string, string>
  /** Set when Node must pass the argument list verbatim to cmd.exe. */
  windowsVerbatimArguments?: boolean
}

export interface ResolveLanguageServerOptions {
  platform?: NodeJS.Platform
  resourcesPath?: string
  cwd?: string
  env?: NodeJS.ProcessEnv
  execPath?: string
  exists?: (candidatePath: string) => boolean
  readTextFile?: (filePath: string) => string | null
}

interface ServerSpec {
  binary: string
  packageName: string
}

const SERVERS: Record<LspLanguage, ServerSpec> = {
  typescript: { binary: 'typescript-language-server', packageName: 'typescript-language-server' },
  python: { binary: 'basedpyright-langserver', packageName: 'basedpyright' }
}

const SERVER_ARGS = ['--stdio']
/** cmd.exe expands %VAR% even inside quotes, so reject anything it could reinterpret. */
const UNSAFE_WINDOWS_SHIM_CHARS = /["%\r\n\0]/

function defaultReadTextFile(filePath: string): string | null {
  try {
    return readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

function readPackageBinEntry(
  pathApi: PlatformPath,
  packageDir: string,
  binary: string,
  exists: (candidatePath: string) => boolean,
  readTextFile: (filePath: string) => string | null
): string | null {
  const raw = readTextFile(pathApi.join(packageDir, 'package.json'))
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null

  const bin = parsed.bin
  let relativeEntry: string | null = null
  if (typeof bin === 'string') {
    relativeEntry = bin
  } else if (isRecord(bin) && typeof bin[binary] === 'string') {
    relativeEntry = bin[binary]
  }
  if (!relativeEntry) return null

  const packageRoot = pathApi.resolve(packageDir)
  const entryPath = pathApi.resolve(packageRoot, relativeEntry)
  const relative = pathApi.relative(packageRoot, entryPath)
  if (relative === '' || relative === '..' || relative.startsWith(`..${pathApi.sep}`) || pathApi.isAbsolute(relative)) {
    return null
  }
  return exists(entryPath) ? entryPath : null
}

function nodeLaunch(entryPath: string, execPath: string): LanguageServerLaunch {
  return {
    command: execPath,
    args: [entryPath, ...SERVER_ARGS],
    // Electron binaries act as Node when this variable is set, so packaged
    // builds use their own runtime and do not need a system Node install.
    env: { ELECTRON_RUN_AS_NODE: '1' }
  }
}

function windowsCmdExe(pathApi: PlatformPath, env: NodeJS.ProcessEnv): string {
  if (env.ComSpec) return env.ComSpec
  return pathApi.join(env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe')
}

function cmdShimLaunch(pathApi: PlatformPath, shimPath: string, env: NodeJS.ProcessEnv): LanguageServerLaunch | null {
  if (UNSAFE_WINDOWS_SHIM_CHARS.test(shimPath)) return null
  if (SERVER_ARGS.some((arg) => UNSAFE_WINDOWS_SHIM_CHARS.test(arg))) return null
  const quotedArgs = SERVER_ARGS.map((arg) => `"${arg}"`).join(' ')
  return {
    command: windowsCmdExe(pathApi, env),
    args: ['/d', '/s', '/c', `""${shimPath}" ${quotedArgs}"`],
    windowsVerbatimArguments: true
  }
}

function resolveInModulesDir(
  pathApi: PlatformPath,
  modulesDir: string,
  spec: ServerSpec,
  platform: NodeJS.Platform,
  exists: (candidatePath: string) => boolean,
  readTextFile: (filePath: string) => string | null,
  execPath: string,
  env: NodeJS.ProcessEnv
): LanguageServerLaunch | null {
  const binDir = pathApi.join(modulesDir, '.bin')

  if (platform === 'win32') {
    const exePath = pathApi.join(binDir, `${spec.binary}.exe`)
    if (exists(exePath)) return { command: exePath, args: [...SERVER_ARGS] }
  }

  // Prefer the real package entry point over a .cmd shim. Running it with the
  // Electron runtime and ELECTRON_RUN_AS_NODE works without a system Node install.
  const entryPath = readPackageBinEntry(
    pathApi,
    pathApi.join(modulesDir, spec.packageName),
    spec.binary,
    exists,
    readTextFile
  )
  if (entryPath) return nodeLaunch(entryPath, execPath)

  if (platform === 'win32') {
    const shimPath = pathApi.join(binDir, `${spec.binary}.cmd`)
    if (exists(shimPath)) return cmdShimLaunch(pathApi, shimPath, env)
  } else {
    const binaryPath = pathApi.join(binDir, spec.binary)
    if (exists(binaryPath)) return { command: binaryPath, args: [...SERVER_ARGS] }
  }
  return null
}

function resolveOnPath(
  pathApi: PlatformPath,
  spec: ServerSpec,
  platform: NodeJS.Platform,
  exists: (candidatePath: string) => boolean,
  env: NodeJS.ProcessEnv
): LanguageServerLaunch | null {
  const rawPath = env.PATH ?? env.Path ?? ''
  for (const dir of rawPath.split(pathApi.delimiter)) {
    if (!dir) continue
    const directory = pathApi.resolve(dir)
    if (platform === 'win32') {
      const exePath = pathApi.join(directory, `${spec.binary}.exe`)
      if (exists(exePath)) return { command: exePath, args: [...SERVER_ARGS] }
      const shimPath = pathApi.join(directory, `${spec.binary}.cmd`)
      if (exists(shimPath)) {
        const launch = cmdShimLaunch(pathApi, shimPath, env)
        if (launch) return launch
      }
    } else {
      const binaryPath = pathApi.join(directory, spec.binary)
      if (exists(binaryPath)) return { command: binaryPath, args: [...SERVER_ARGS] }
    }
  }
  return null
}

export function resolveLanguageServerLaunch(
  language: LspLanguage,
  options: ResolveLanguageServerOptions = {}
): LanguageServerLaunch | null {
  const spec = SERVERS[language]
  if (!spec) return null

  const platform = options.platform ?? process.platform
  const pathApi: PlatformPath = platform === 'win32' ? win32 : posix
  const exists = options.exists ?? existsSync
  const readTextFile = options.readTextFile ?? defaultReadTextFile
  const env = options.env ?? process.env
  const execPath = options.execPath ?? process.execPath
  const resourcesPath = options.resourcesPath ?? process.resourcesPath ?? ''
  const cwd = options.cwd ?? process.cwd()

  const modulesDirs: string[] = []
  if (resourcesPath) {
    modulesDirs.push(pathApi.resolve(resourcesPath, 'app.asar.unpacked', 'node_modules'))
    modulesDirs.push(pathApi.resolve(resourcesPath, 'app', 'node_modules'))
  }
  if (cwd) modulesDirs.push(pathApi.resolve(cwd, 'node_modules'))

  for (const modulesDir of modulesDirs) {
    const launch = resolveInModulesDir(pathApi, modulesDir, spec, platform, exists, readTextFile, execPath, env)
    if (launch) return launch
  }
  return resolveOnPath(pathApi, spec, platform, exists, env)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
