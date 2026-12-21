export interface TaskDefinition {
  label: string
  command: string
  args?: string[]
  cwd?: string
}

export function parseTasksJson(text: string): TaskDefinition[] {
  try {
    const parsed = JSON.parse(text)
    const tasks = Array.isArray(parsed?.tasks) ? parsed.tasks : Array.isArray(parsed) ? parsed : []
    return tasks.map((task: Record<string, unknown>) => ({
      label: String(task?.label ?? task?.name ?? ''),
      command: String(task?.command ?? task?.script ?? ''),
      args: Array.isArray(task?.args) ? task.args.map(String) : undefined,
      cwd: typeof task?.cwd === 'string' ? task.cwd : undefined
    })).filter((task: TaskDefinition) => task.label && task.command)
  } catch {
    return []
  }
}

export function validateTask(task: TaskDefinition): string | null {
  if (!task.label.trim()) return 'Task label is required.'
  if (!task.command.trim()) return 'Task command is required.'
  return null
}

export interface TemplateFile {
  path: string
  content: string
}

export function templateFiles(template: string): TemplateFile[] {
  switch (template) {
    case 'node-ts':
      return [
        { path: 'package.json', content: '{\n  "name": "app",\n  "version": "1.0.0",\n  "scripts": { "build": "tsc", "start": "node dist/index.js" },\n  "devDependencies": { "typescript": "^5.0.0" }\n}\n' },
        { path: 'tsconfig.json', content: '{ "compilerOptions": { "outDir": "dist", "rootDir": "src", "strict": true, "esModuleInterop": true }, "include": ["src"] }\n' },
        { path: 'src/index.ts', content: 'console.log("Hello from TypeScript")\n' }
      ]
    case 'python':
      return [
        { path: 'main.py', content: 'print("Hello from Python")\n' },
        { path: 'requirements.txt', content: '' }
      ]
    case 'static':
      return [
        { path: 'index.html', content: '<!doctype html><html><body><h1>Hello</h1></body></html>\n' }
      ]
    case 'electron':
      return [
        { path: 'package.json', content: '{\n  "name": "electron-app",\n  "version": "1.0.0",\n  "main": "main.js",\n  "scripts": { "start": "electron ." }\n}\n' },
        { path: 'main.js', content: 'const { app, BrowserWindow } = require("electron")\napp.whenReady().then(() => new BrowserWindow().loadURL("data:text/html,hi"))\n' }
      ]
    default:
      return [{ path: 'README.md', content: '# New project\\n' }]
  }
}

export function parseNodeVersionRequirement(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  return trimmed.replace(/^v/, '')
}

export function detectPackageManager(files: string[]): 'npm' | 'pnpm' | 'yarn' | 'bun' {
  if (files.includes('bun.lockb') || files.includes('bun.lock')) return 'bun'
  if (files.includes('pnpm-lock.yaml')) return 'pnpm'
  if (files.includes('yarn.lock')) return 'yarn'
  return 'npm'
}

export interface SshProfile {
  name: string
  host: string
  user: string
  port: number
  keyPath?: string
}

export function validateSshProfile(profile: SshProfile): string | null {
  if (!profile.name.trim()) return 'Profile name is required.'
  if (!profile.host.trim()) return 'Host is required.'
  if (!profile.user.trim()) return 'User is required.'
  if (!Number.isInteger(profile.port) || profile.port < 1 || profile.port > 65535) return 'Port must be between 1 and 65535.'
  return null
}