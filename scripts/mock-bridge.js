/* eslint-disable no-undef */
const toolFixture = (window.__screenshotFixtures && window.__screenshotFixtures.tools) || [
  { name: 'Docker', available: false, version: null, installHint: 'Install Docker Desktop.' },
  { name: 'Docker Compose', available: false, version: null, installHint: 'Install Docker Desktop.' },
  { name: 'WSL', available: false, version: null, installHint: 'Enable WSL in Windows features.' },
  { name: 'SSH', available: false, version: null, installHint: 'Install OpenSSH client.' },
  { name: 'SFTP', available: false, version: null, installHint: 'Install OpenSSH client.' }
]
const fixtureFiles = (window.__screenshotFixtures && window.__screenshotFixtures.files) || {}
const specDraftFixture = (window.__screenshotFixtures && window.__screenshotFixtures.specDraft) || '# Goal\n\nDraft a change.\n\n## Steps\n\n1. Do the work.'
const inlineEditFixture = (window.__screenshotFixtures && window.__screenshotFixtures.inlineEditResult) || 'const value: number = 0\n\n  return `Welcome, ${name}`'
const terminalOutputsFixture = (window.__screenshotFixtures && window.__screenshotFixtures.terminalOutputs) || {}
const readmeFixture = [
  '# Cometflow Sample Project',
  '',
  'A small sample workspace used to preview the editor and rendered Markdown.',
  '',
  '## Getting started',
  '',
  '1. Install dependencies with `npm install`.',
  '2. Start the development server with `npm run dev`.',
  '3. Open http://localhost:5173 in a browser.',
  '',
  '## Scripts',
  '',
  '| Command | What it does |',
  '| --- | --- |',
  '| `npm run dev` | Start the local dev server |',
  '| `npm test` | Run the test suite |',
  '| `npm run build` | Build for production |',
  '',
  '## Example',
  '',
  '```ts',
  'export function greet(name: string): string {',
  '  return `Hello, ${name}!`',
  '}',
  '```',
  '',
  '- Light and dark editor themes',
  '- Project-wide search and replace',
  '- Local models through Ollama'
].join('\n')
const notebookFixture = JSON.stringify({
  cells: [
    {
      cell_type: 'markdown',
      metadata: {},
      source: ['# Sales analysis\n', '\n', 'Load the sample orders and total revenue by region.']
    },
    {
      cell_type: 'code',
      execution_count: 2,
      metadata: {},
      source: [
        'import pandas as pd\n',
        "orders = pd.read_csv('orders.csv')\n",
        "orders.groupby('region')['revenue'].sum()"
      ],
      outputs: [
        {
          output_type: 'execute_result',
          execution_count: 2,
          data: {
            'text/plain': [
              'region\nNorth    48210\nSouth    39175\nWest     52340\nName: revenue, dtype: int64'
            ]
          },
          metadata: {}
        }
      ]
    }
  ],
  metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' } },
  nbformat: 4,
  nbformat_minor: 5
})
const modelsFixture = {
  online: true,
  cliAvailable: true,
  providerLabel: 'Ollama',
  baseUrl: 'http://127.0.0.1:11434',
  version: '0.6.2',
  models: [
    {
      name: 'qwen2.5-coder:7b',
      sizeBytes: 4683075000,
      parameterSize: '7.6B',
      quantization: 'Q4_K_M',
      family: 'qwen2',
      modifiedAt: '2026-12-20T09:14:00.000Z'
    },
    {
      name: 'qwen2.5-coder:1.5b',
      sizeBytes: 986308000,
      parameterSize: '1.5B',
      quantization: 'Q4_K_M',
      family: 'qwen2',
      modifiedAt: '2026-12-19T18:45:00.000Z'
    },
    {
      name: 'llama3.2:3b',
      sizeBytes: 2019393189,
      parameterSize: '3.2B',
      quantization: 'Q4_K_M',
      family: 'llama',
      modifiedAt: '2026-12-18T16:02:00.000Z'
    }
  ],
  totalRamBytes: 17179869184,
  error: null
}
window.cometflow = {
  platform: 'linux',
  app: { getInfo: async () => ({ name: 'Cometflow IDE', version: '2.3.0', dataPath: '/tmp/cometflow' }), openExternal: async () => undefined, logError: async () => undefined },
  clipboard: { writeText: async () => undefined },
  settings: { get: async () => ({ appTheme: 'light', editorTheme: 'light', editorFontSize: 14, editorTabSize: 2, editorWordWrap: false, editorMinimap: true, temperature: 0.7, systemPrompt: '', ollamaUrl: 'http://127.0.0.1:11434', showIgnoredFolders: false, autocompleteEnabled: true, autocompleteModel: null, autocompleteMaxChars: 4096, selectedModel: 'qwen2.5-coder:7b', githubClientId: null, sendOnEnter: true, formatOnSave: true, snippets: [], keybindings: {}, aiAutoContext: true, chatCompression: true, lowMemoryMode: false, taskModels: {}, projectProfiles: {}, deployProviders: [] }), save: async (s) => s },
  workspace: { load: async () => ({ threads: [], activeThreadId: null }), save: async () => undefined },
  project: {
    openDialog: async () => ({ path: '/tmp/sample-workspace', name: 'sample-workspace' }),
    open: async (p) => ({ path: p || '/tmp/sample-workspace', name: 'sample-workspace' }),
    close: async () => undefined,
    list: async (dir) => {
      const d = dir || ''
      if (d === '') return [
        { path: 'src', name: 'src', kind: 'directory' },
        { path: 'package.json', name: 'package.json', kind: 'file' },
        { path: 'README.md', name: 'README.md', kind: 'file' },
        { path: 'notebook.ipynb', name: 'notebook.ipynb', kind: 'file' }
      ]
      if (d === 'src') return [
        { path: 'src/index.ts', name: 'index.ts', kind: 'file' },
        { path: 'src/main.py', name: 'main.py', kind: 'file' }
      ]
      return []
    },
    readFile: async (p) => {
      if (Object.prototype.hasOwnProperty.call(fixtureFiles, p)) {
        const content = fixtureFiles[p]
        return { path: p, content, size: content.length }
      }
      if (p === '.cometflow/workflows/canvas.json') {
        const c = '{"steps":[{"id":"step-1","x":60,"y":60,"kind":"task","summary":"Build"},{"id":"step-2","x":280,"y":60,"kind":"test","summary":"npm test"},{"id":"step-3","x":500,"y":60,"kind":"git-commit","summary":"Batch 47"}],"edges":[{"from":"step-1","to":"step-2"},{"from":"step-2","to":"step-3"}]}'
        return { path: p, content: c, size: c.length }
      }
      return ({ path: p, content: {"src/index.ts": "/* eslint-disable */\nexport function greet(name: string): string {\n  const unused = 42\n  return `Hello ${name}`\n}\n\nconst value: number = 'wrong'\n", "src/main.py": "def greet(name):\n    unused = 42\n    return f\"Hello {name}\"\n", "package.json": "{\"name\":\"demo\",\"version\":\"1.0.0\"}\n", "README.md": readmeFixture, "notebook.ipynb": notebookFixture, "index.html": "<!DOCTYPE html><html><head><title>Preview</title></head><body><h1>Preview page</h1><p>This is a live preview served locally.</p><div style='width:120px;height:80px;background:#4f46e5;border-radius:8px;margin-top:12px'></div></body></html>"}[p] || '', size: ({"src/index.ts": "/* eslint-disable */\nexport function greet(name: string): string {\n  const unused = 42\n  return `Hello ${name}`\n}\n\nconst value: number = 'wrong'\n", "src/main.py": "def greet(name):\n    unused = 42\n    return f\"Hello {name}\"\n", "package.json": "{\"name\":\"demo\",\"version\":\"1.0.0\"}\n", "README.md": readmeFixture, "notebook.ipynb": notebookFixture, "index.html": "<!DOCTYPE html><html><head><title>Preview</title></head><body><h1>Preview page</h1><p>This is a live preview served locally.</p><div style='width:120px;height:80px;background:#4f46e5;border-radius:8px;margin-top:12px'></div></body></html>"}[p] || '').length })
    },
          writeFile: async (p, c) => { fixtureFiles[p] = c; return { path: p, content: c, size: c.length } },
    applyWrite: async (p, c) => { fixtureFiles[p] = c; return { path: p, content: c, size: c.length } },
    searchFiles: async () => ({ files: ['src/index.ts','src/main.py','package.json','README.md'] }),
    createFile: async (parent, name) => ({ path: (parent ? parent + '/' + name : name) }),
    createFolder: async (parent, name) => ({ path: (parent ? parent + '/' + name : name) }),
    rename: async (oldPath, newName) => ({ path: oldPath.split('/').slice(0,-1).concat(newName).join('/') }),
    remove: async () => undefined
  },
  editorSession: { load: async () => ({ folderPath: '/tmp/sample-workspace', openTabs: [], activeTab: null }), save: async () => undefined },
  modelManager: { catalog: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }), refresh: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }) },
  models: { detect: async () => modelsFixture, pull: async () => ({ jobId: '1' }), cancelPull: async () => undefined, delete: async () => undefined, onPullEvent: () => () => {} },
  git: {
    status: async () => ({ changes: [{ path: 'src/index.ts', status: 'modified' }] }),
    snapshot: async () => ({ gitAvailable: true, gitVersion: '2.43.0', gitDownloadUrl: 'https://git-scm.com', repo: { root: '/tmp/sample-workspace', name: 'sample-workspace', branch: 'main', detached: false, unborn: false, headShort: 'abc1234', upstream: 'origin/main', ahead: 1, behind: 0, remoteName: 'origin', remoteUrl: 'https://github.com/example/sample.git', github: { owner: 'example', repo: 'sample', webUrl: 'https://github.com/example/sample' } }, changes: [{ path: 'src/index.ts', originalPath: null, kind: 'modified', staged: false, code: 'M' }], branches: [{ name: 'main', fullName: 'refs/heads/main', remote: false, current: true, upstream: 'origin/main', ahead: 1, behind: 0, gone: false, commit: 'abc1234', subject: 'Initial' }], history: [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }], conflicted: false }),
    diff: async () => ({ path: 'src/index.ts', staged: false, diff: '@@ -1 +1 @@\n-old\n+new', truncated: false, binary: false }),
    onCloneProgress: () => () => {},
    stage: async () => ({ ok: true }),
    unstage: async () => ({ ok: true }),
    stageAll: async () => ({ ok: true }),
    unstageAll: async () => ({ ok: true }),
    commit: async () => ({ ok: true, message: 'Committed', conflicts: [], failure: null }),
    commitAndPush: async () => ({ ok: true, message: 'Committed and pushed', conflicts: [], failure: null }),
    push: async () => ({ ok: true, message: 'Pushed', conflicts: [], failure: null }),
    pull: async () => ({ ok: true, message: 'Pulled', conflicts: [], failure: null }),
    sync: async () => ({ ok: true, message: 'Synced', conflicts: [], failure: null }),
    fetch: async () => ({ ok: true, message: 'Fetched', conflicts: [], failure: null }),
    abortMerge: async () => ({ ok: true, message: 'Aborted', conflicts: [], failure: null }),
    createBranch: async () => ({ ok: true, message: 'Created', conflicts: [], failure: null }),
    switchBranch: async () => ({ ok: true, message: 'Switched', conflicts: [], failure: null }),
    init: async () => ({ ok: true, message: 'Initialized', conflicts: [], failure: null }),
    setRemote: async () => ({ ok: true, message: 'Remote saved', conflicts: [], failure: null }),
    chooseCloneTarget: async () => '/tmp',
    clone: async () => ({ ok: true, message: 'Cloned', path: '/tmp/sample-workspace' }),
    history: async () => [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }]
  },
  github: {
    status: async () => ({ configured: true, configSource: 'builtin', signedIn: false, user: null, encryptionAvailable: true, deviceFlowUrl: 'https://github.com/login/device' }),
    startDevice: async () => ({ flowId: 'f1', userCode: 'ABCD-EFGH', verificationUri: 'https://github.com/login/device', expiresInSeconds: 900, intervalSeconds: 5 }),
    pollDevice: async () => ({ state: 'pending', message: null, intervalSeconds: null, user: null }),
    cancelDevice: async () => undefined,
    signOut: async () => ({ configured: true, configSource: 'builtin', signedIn: false, user: null, encryptionAvailable: true, deviceFlowUrl: 'https://github.com/login/device' })
  },
  githubAuth: { status: async () => ({ connected: false }) },
  mcp: { list: async () => ([{ name: 'files', transport: 'stdio', state: 'ready', error: null, tools: [{ name: 'read_file', description: 'Read a project file.', inputSchema: null }, { name: 'search', description: 'Search text in the project.', inputSchema: null }] }]), refresh: async () => ([{ name: 'files', transport: 'stdio', state: 'ready', error: null, tools: [{ name: 'read_file', description: 'Read a project file.', inputSchema: null }, { name: 'search', description: 'Search text in the project.', inputSchema: null }] }]), callTool: async () => ({ ok: true, content: null, error: null, denied: false }) },
  terminal: (function () {
    const listeners = new Set()
    const emit = (event) => { for (const listener of Array.from(listeners)) { try { listener(event) } catch { /* ignore */ } } }
    let nextId = 0
    return {
      list: async () => [],
      runCommands: async () => ([
        { id: 'npm-test', label: 'npm test', command: 'npm test', description: 'Run the test script from package.json' },
        { id: 'npm-dev', label: 'npm run dev', command: 'npm run dev', description: 'Start the development script from package.json' }
      ]),
      create: async () => {
        nextId += 1
        const id = 'term-' + nextId
        setTimeout(() => emit({ id, type: 'data', text: 'Shell started in /tmp/sample-workspace\n' }), 20)
        return { ok: true, id, shellLabel: 'bash' }
      },
      write: async (id, data) => {
        const command = String(data).trim()
        const output = terminalOutputsFixture[command] || ('$ ' + command + '\n')
        setTimeout(() => emit({ id, type: 'data', text: '\n$ ' + command + '\n' + output + '\n' }), 20)
        return true
      },
      kill: async (id) => { emit({ id, type: 'exit', exitCode: 0, message: 'Shell exited.' }) },
      onEvent: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }
    }
  })(),
  search: { project: async () => [] },
  packages: { list: async () => ({ items: [] }), run: async () => ({ jobId: '1' }), onEvent: () => () => {} },
  format: { document: async (r) => ({ content: r.content }) },
  lsp: { start: async () => undefined, stop: async () => undefined, request: async () => null, notify: async () => undefined, onStatus: (cb) => { setTimeout(() => cb({ language: 'typescript', status: 'ready' }), 100); return () => {} }, onDiagnostics: (cb) => { setTimeout(() => cb({ uri: 'file:///src/index.ts', diagnostics: [{ severity: 1, message: 'Type error', range: { start: { line: 5, character: 0 } } }, { severity: 2, message: 'unused variable', range: { start: { line: 1, character: 6 } } }] }), 300); return () => {} } },
  eslint: { lintFile: async () => ([{ path: 'src/index.ts', severity: 'warning', message: 'no-unused-vars (no-unused-vars)', line: 2, column: 9 }]), lintProject: async () => ([{ path: 'src/index.ts', severity: 'warning', message: 'no-unused-vars (no-unused-vars)', line: 2, column: 9 }]) },
  apiKeys: { statuses: async () => ({}), save: async () => ({}), remove: async () => ({}) },
  deploy: { get: async () => ([{ provider: 'vercel', status: 'not_set', masked: null, verified: false }, { provider: 'cloudflare', status: 'not_set', masked: null, verified: false }]), save: async (p, t) => ({ provider: p, status: 'saved', masked: '••••' + String(t).slice(-4), verified: false }), remove: async (p) => ({ provider: p, status: 'not_set', masked: null, verified: false }), verify: async (p) => ({ provider: p, status: 'valid', masked: '••••token', verified: true }), run: async () => ({ jobId: '1' }), onEvent: () => () => {} },
  chat: { start: async () => ({}), cancel: async () => undefined, onEvent: () => () => {} },
  agent: (function () {
    const listeners = new Set()
    const permListeners = new Set()
    const emit = (event) => { for (const listener of Array.from(listeners)) { try { listener(event) } catch { /* ignore */ } } }
    const emitPermission = (request) => { for (const listener of Array.from(permListeners)) { try { listener(request) } catch { /* ignore */ } } }
    let currentRequestId = null
    let pendingPermissionId = null
    let cancelled = false
    return {
      run: async (request) => {
        const prompt = request && typeof request.prompt === 'string' ? request.prompt : ''
        currentRequestId = request && request.requestId ? request.requestId : null
        cancelled = false
        if (prompt.includes('Draft a Markdown spec') && request && request.requestId) {
          const chunks = specDraftFixture.match(/.{1,24}/g) || [specDraftFixture]
          for (const chunk of chunks) {
            if (cancelled) {
              emit({ requestId: request.requestId, type: 'error', message: 'Stopped.' })
              return {}
            }
            await new Promise((resolve) => setTimeout(resolve, 12))
            emit({ requestId: request.requestId, type: 'delta', content: chunk })
          }
          if (cancelled) {
            emit({ requestId: request.requestId, type: 'error', message: 'Stopped.' })
            return {}
          }
          emit({ requestId: request.requestId, type: 'answer', content: specDraftFixture })
          return {}
        }
        let content = null
        if (prompt.includes('Edit the following code per instruction')) content = inlineEditFixture
        if (content && request && request.requestId) {
          await new Promise((resolve) => setTimeout(resolve, 20))
          emit({ requestId: request.requestId, type: 'answer', content })
          return {}
        }
        if (request && request.requestId) {
          const permId = 'perm-' + request.requestId
          pendingPermissionId = permId
          await new Promise((resolve) => setTimeout(resolve, 20))
          emitPermission({ id: permId, requestId: request.requestId, action: 'mcp-tool', detail: 'read_file', prompt: 'The agent wants to call an MCP tool: read_file. Allow?', server: 'files', tool: 'read_file', arguments: { path: 'src/index.ts' } })
        }
        return {}
      },
      cancel: async (requestId) => { if (!requestId || requestId === currentRequestId) cancelled = true; return undefined },
      apply: async () => ({ filesChanged: 1, additions: 1, deletions: 0, files: ['src/index.ts'] }),
      undo: async () => undefined,
      checkpoints: async () => [],
      recovery: async () => null,
      pause: async () => undefined,
      resume: async () => undefined,
      onEvent: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      onPermissionRequest: (listener) => { permListeners.add(listener); return () => { permListeners.delete(listener) } },
      respondPermission: async (id, allow) => {
        if (pendingPermissionId !== id) return
        pendingPermissionId = null
        if (allow && currentRequestId) {
          await new Promise((resolve) => setTimeout(resolve, 20))
          emit({ requestId: currentRequestId, type: 'answer', content: 'Called read_file on src/index.ts. Result: export function greet(name) { return `Hello ${name}` }' })
        } else if (currentRequestId) {
          emit({ requestId: currentRequestId, type: 'error', message: 'Permission denied' })
        }
      }
    }
  })(),
  extensions: { list: async () => [], setEnabled: async (id, enabled) => ({ id, enabled, name: id, version: '1.0.0', description: '', commands: [], main: 'index.js', folderPath: '/tmp', error: null }), reload: async () => [], openFolder: async () => undefined, runCommand: async () => undefined, getCommands: async () => [] },
  cloudModels: { list: async () => [] },
  autocomplete: { complete: async () => ({ text: '', requestId: 'a1' }), cancel: async () => undefined },
  codebase: {
    start: async () => ({ status: 'idle', files: 0, symbols: 0 }),
    cancel: async () => ({ status: 'idle', files: 0, symbols: 0 }),
    status: async () => ({ status: 'idle', files: 0, symbols: 0 }),
    clear: async () => ({ status: 'idle', files: 0, symbols: 0 }),
    search: async () => [],
    get: async () => ({ symbols: [], files: { 'src/index.ts': { imports: ['src/app.ts', 'src/utils.ts'] }, 'src/app.ts': { imports: ['src/utils.ts'] }, 'src/utils.ts': { imports: [] }, 'src/view.tsx': { imports: ['src/app.ts'] } }, outline: [] })
  },
  githubApi: {
    listPulls: async () => [],
    getPull: async () => null,
    listPullFiles: async () => [],
    listPullComments: async () => [],
    createPull: async () => ({}),
    createReviewComment: async () => ({}),
    submitReview: async () => ({}),
    listIssues: async () => [],
    getIssue: async () => null,
    createIssue: async () => ({}),
    updateIssue: async () => ({}),
    listRuns: async () => [],
    getRun: async () => null,
    listJobs: async () => [],
    getJobLog: async () => ({ log: '' })
  },
  debug: {
    start: async () => ({ ok: false, message: 'Debugger is not available in this capture environment.' }),
    pause: async () => undefined,
    continue: async () => undefined,
    stepOver: async () => undefined,
    stepInto: async () => undefined,
    stepOut: async () => undefined,
    stop: async () => undefined,
    setBreakpoints: async () => [],
    evaluate: async () => ({ result: '', error: null }),
    onEvent: () => () => {}
  },
  hardware: { detect: async () => ({ totalRamBytes: 17179869184, freeRamBytes: 7301444403, freeDiskBytes: 251658240000, cpuName: 'AMD Ryzen 7 5800X 8-Core Processor', cpuCores: 8, gpuName: 'NVIDIA GeForce RTX 3060', vramBytes: 8589934592 }) },
  tools: { detect: async () => toolFixture },
  process: { metrics: async () => ({ cpuPercent: 3, memoryBytes: 220200960 }), listProcesses: async () => [], stopProcess: async () => undefined },
  timeMachine: { list: async () => ([{ id: 'cp-1', timestamp: Date.now(), label: 'manual', files: ['src/index.ts'], sizeBytes: 120 }, { id: 'cp-2', timestamp: Date.now() - 60000, label: 'agent edit', files: ['src/app.ts'], sizeBytes: 80 }]), create: async () => ({}), restore: async () => ({}), read: async () => '/* before */\nexport const x = 1\n' },
  sqlite: { open: async () => ({ ok: false }), tables: async () => [], schema: async () => [], query: async () => ({ rows: [], error: 'SQLite is not available in this capture environment.' }) },
  preview: (function () {
    const listeners = []
    const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Preview</title><style>body{font-family:sans-serif;margin:24px;color:#111;background:#ffffff}h1{margin:0 0 8px;font-size:28px}p{margin:0 0 12px;color:#374151}.box{width:100%;max-width:420px;height:180px;background:#4f46e5;border-radius:12px;margin-top:12px}.box2{width:60%;height:48px;background:#10b981;border-radius:8px;margin-top:12px}</style></head><body><h1>Preview page</h1><p>This is a live preview served locally.</p><div class="box"></div><div class="box2"></div><script>console.log("Preview server started");console.info("Loaded index.html");console.error("Uncaught ReferenceError: foo is not defined")</script></body></html>'
    const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(html)
    const notify = (event) => { for (const l of listeners.slice()) { try { l(event) } catch { /* ignore */ } } }
    const scheduleConsole = () => {
      setTimeout(() => {
        const targets = document.querySelectorAll('.preview-panel__frame')
        const entries = [
          { level: 0, message: 'Preview server started' },
          { level: 1, message: 'Loaded index.html' },
          { level: 2, message: 'Uncaught ReferenceError: foo is not defined' }
        ]
        for (const target of targets) {
          for (const entry of entries) {
            try {
              const ev = new CustomEvent('console-message')
              ev.level = entry.level
              ev.message = entry.message
              target.dispatchEvent(ev)
            } catch { /* ignore */ }
          }
        }
      }, 1600)
    }
    return {
      start: async () => {
        notify({ type: 'started' })
        setTimeout(() => notify({ type: 'url', url: dataUrl }), 150)
        scheduleConsole()
        return { ok: true, status: 'running', url: dataUrl }
      },
      stop: async () => { notify({ type: 'exit', code: 0 }); return { ok: true } },
      reload: async () => { return { ok: true } },
      screenshot: async () => ({ ok: true, path: '/tmp/preview.png' }),
      onEvent: (listener) => { listeners.push(listener); return () => { const i = listeners.indexOf(listener); if (i >= 0) listeners.splice(i, 1) } }
    }
  })(),
  testing: {
    discover: async () => [],
    runAll: async () => ({ ok: false }),
    runFile: async () => ({ ok: false }),
    runOne: async () => ({ ok: false }),
    coverage: async () => null
  },
  aiCoding: { run: async () => ({ ok: false }), cancel: async () => undefined, onEvent: () => () => {} },
}
// Any namespace or method added later still resolves, so captures never break again.
const stubThing = () => {
  const fn = async () => []
  return new Proxy(fn, {
    get: (_t, prop) => (typeof prop === 'string' ? async () => [] : undefined),
    apply: () => Promise.resolve([])
  })
}
const deepMock = (target) => new Proxy(target, {
  get(obj, key) {
    if (typeof key !== 'string') return obj[key]
    if (key in obj) {
      const value = obj[key]
      return value && typeof value === 'object' && !Array.isArray(value) ? deepMock(value) : value
    }
    return stubThing()
  }
})
window.cometflow = deepMock(window.cometflow)
try { window.localStorage.setItem('cometflow.onboarding.v1', 'done') } catch { /* ignore */ }
