/* eslint-disable no-undef */
window.cometflow = {
  platform: 'linux',
  app: { getInfo: async () => ({ name: 'Cometflow IDE', version: '2.0.0', dataPath: '/tmp/cometflow' }), openExternal: async () => undefined, logError: async () => undefined },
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
    readFile: async (p) => ({ path: p, content: {"src/index.ts": "/* eslint-disable */\nexport function greet(name: string): string {\n  const unused = 42\n  return `Hello ${name}`\n}\n\nconst value: number = 'wrong'\n", "src/main.py": "def greet(name):\n    unused = 42\n    return f\"Hello {name}\"\n", "package.json": "{\"name\":\"demo\",\"version\":\"1.0.0\"}\n", "README.md": "# Sample\n", "notebook.ipynb": "{\"cells\":[{\"cell_type\":\"code\",\"source\":[\"print(1)\"]}]}"}[p] || '', size: ({"src/index.ts": "/* eslint-disable */\nexport function greet(name: string): string {\n  const unused = 42\n  return `Hello ${name}`\n}\n\nconst value: number = 'wrong'\n", "src/main.py": "def greet(name):\n    unused = 42\n    return f\"Hello {name}\"\n", "package.json": "{\"name\":\"demo\",\"version\":\"1.0.0\"}\n", "README.md": "# Sample\n", "notebook.ipynb": "{\"cells\":[{\"cell_type\":\"code\",\"source\":[\"print(1)\"]}]}"}[p] || '').length }),
    writeFile: async (p, c) => ({ path: p, content: c, size: c.length }),
    searchFiles: async () => ({ files: ['src/index.ts','src/main.py','package.json','README.md'] }),
    createFile: async (parent, name) => ({ path: (parent ? parent + '/' + name : name) }),
    createFolder: async (parent, name) => ({ path: (parent ? parent + '/' + name : name) }),
    rename: async (oldPath, newName) => ({ path: oldPath.split('/').slice(0,-1).concat(newName).join('/') }),
    remove: async () => undefined
  },
  editorSession: { load: async () => ({ folderPath: '/tmp/sample-workspace', openTabs: [], activeTab: null }), save: async () => undefined },
  modelManager: { catalog: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }), refresh: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }) },
  models: { detect: async () => ({ online: false, cliAvailable: false, providerLabel: 'Ollama', baseUrl: 'http://127.0.0.1:11434', version: null, models: [], totalRamBytes: 0, error: null }), pull: async () => ({ jobId: '1' }), cancelPull: async () => undefined, delete: async () => undefined, onPullEvent: () => () => {} },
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
  terminal: { list: async () => [], runCommands: async () => [], create: async () => ({ ok: false, message: 'no terminal' }), write: async () => false, kill: async () => undefined, onEvent: () => () => {} },
  search: { project: async () => [] },
  packages: { list: async () => (y\XÚØYÙ\ÎˆÈ\Ýˆ\Þ[˜È

HOˆ
È[\Îˆ×HJK[Žˆ\Þ[˜È

HOˆ
È›Ø’Yˆ	ÌIÈJKÛ‘]™[ˆ

HOˆ

HOˆßHKˆ›Ü›X]ˆÈØÝ[Y[ˆ\Þ[˜È
ŠHOˆ
ÈÛÛ[ˆ‹˜ÛÛ[JHKˆÜˆÈÝ\ˆ\Þ[˜È

HOˆ[™Yš[™YÝÜˆ\Þ[˜È

HOˆ[™Yš[™Y™\]Y\Ýˆ\Þ[˜È

HOˆ[›ÝYžNˆ\Þ[˜È

HOˆ[™Yš[™YÛ”Ý]\Îˆ
ØŠHOˆÈÙ][Y[Ý]


HOˆØÛ[™ÝXYÙNˆ	Ý\\ØÜš\	ËÝ]\Îˆ	Ü™XYIßJKL
NÈ™]\›ˆ

HOˆßHKÛ‘XYÛ›ÜÝXÜÎˆ
ØŠHOˆÈÙ][Y[Ý]


HOˆØŠÈ\šNˆ	Ùš[N‹ËËÜÜ˜ËÚ[™^ÉËXYÛ›ÜÝXÜÎˆÞÈÙ]™\š]NˆKY\ÜØYÙNˆ	Õ\H\œ›Ü‰Ë˜[™ÙNˆÈÝ\ˆÈ[™NˆKÚ\˜XÝ\ŽˆHHKÈÙ]™\š]Nˆ‹Y\ÜØYÙNˆ	Ý[\ÙY˜\šXX›IË˜[™ÙNˆÈÝ\ˆÈ[™NˆKÚ\˜XÝ\ŽˆˆHHWHJKÌ
NÈ™]\›ˆ

HOˆßHHKˆ\Û[ˆÈ[š[Nˆ\Þ[˜È

HOˆ
ÞÈ]ˆ	ÜÜ˜ËÚ[™^ÉËÙ]™\š]Nˆ	ÝØ\›š[™ÉËY\ÜØYÙNˆ	Û›Ë][\ÙY]˜\œÈ
›Ë][\ÙY]˜\œÊIË[™Nˆ‹ÛÛ[[ŽˆHWJK[›Ú™XÝˆ\Þ[˜È

HOˆ
ÞÈ]ˆ	ÜÜ˜ËÚ[™^ÉËÙ]™\š]Nˆ	ÝØ\›š[™ÉËY\ÜØYÙNˆ	Û›Ë][\ÙY]˜\œÈ
›Ë][\ÙY]˜\œÊIË[™Nˆ‹ÛÛ[[ŽˆHWJHKˆ\RÙ^\ÎˆÈÝ]\Ù\Îˆ\Þ[˜È

HOˆ
ßJKØ]™Nˆ\Þ[˜È

HOˆ
ßJK™[[Ý™Nˆ\Þ[˜È

HOˆ
ßJHKˆ\ÞNˆÈÙ]ˆ\Þ[˜È

HOˆ
ÞÈ›ÝšY\Žˆ	Ý™\˜Ù[	ËÝ]\Îˆ	Û›ÝÜÙ]	ËX\ÚÙYˆ[™\šYšYYˆ˜[ÙHKÈ›ÝšY\Žˆ	ØÛÝY›\™IËÝ]\Îˆ	Û›ÝÜÙ]	ËX\ÚÙYˆ[™\šYšYYˆ˜[ÙHWJKØ]™Nˆ\Þ[˜È

HOˆ
È›ÝšY\ŽˆÝ]\Îˆ	ÜØ]™Y	ËX\ÚÙYˆ	ø (¸ (¸ (¸ (‰È
ÈÝš[™Ê
KœÛXÙJM
K™\šYšYYˆ˜[ÙHJK™[[Ý™Nˆ\Þ[˜È

HOˆ
È›ÝšY\ŽˆÝ]\Îˆ	Û›ÝÜÙ]	ËX\ÚÙYˆ[™\šYšYYˆ˜[ÙHJK™\šYžNˆ\Þ[˜È

HOˆ
È›ÝšY\ŽˆÝ]\Îˆ	Ý˜[Y	ËX\ÚÙYˆ	ø (¸ (¸ (¸ (ÚÙ[‰Ë™\šYšYYˆYHJK[Žˆ\Þ[˜È

HOˆ
È›Ø’Yˆ	ÌIÈJKÛ‘]™[ˆ

HOˆ

HOˆßHKˆÚ]ˆÈÝ\ˆ\Þ[˜È

HOˆ
ßJKØ[˜Ù[ˆ\Þ[˜È

HOˆ[™Yš[™YÛ‘]™[ˆ

HOˆ

HOˆßHKˆYÙ[ˆÈ[Žˆ\Þ[˜È

HOˆ
ßJKØ[˜Ù[ˆ\Þ[˜È

HOˆ[™Yš[™Y\Nˆ\Þ[˜È

HOˆ
Èš[\ÐÚ[™ÙYˆKY][ÛœÎˆK[][ÛœÎˆš[\ÎˆÉÜÜ˜ËÚ[™^É×HJK[™Îˆ\Þ[˜È

HOˆ[™Yš[™YÛ‘]™[ˆ

HOˆ

HOˆßHKˆ^[œÚ[ÛœÎˆÈ\Ýˆ\Þ[˜È

HOˆ×KÙ][˜X›Yˆ\Þ[˜È
Y[˜X›Y
HOˆ
ÈY[˜X›Y˜[YNˆY™\œÚ[ÛŽˆ	ÌKŒŒ	Ë\ØÜš\[ÛŽˆ	ÉËÛÛ[X[™Îˆ×KXZ[Žˆ	Ú[™^šœÉË›Û\”]ˆ	ËÝ\	Ë\œ›ÜŽˆ[JK™[ØYˆ\Þ[˜È

HOˆ×KÜ[‘›Û\Žˆ\Þ[˜È

HOˆ[™Yš[™Y[ÛÛ[X[™ˆ\Þ[˜È

HOˆ[™Yš[™YÙ]ÛÛ[X[™Îˆ\Þ[˜È

HOˆ×HKˆÛÝY[Ù[ÎˆÈ\Ýˆ\Þ[˜È

HOˆ×HKˆ]]ØÛÛ\]NˆÈÛÛ\]Nˆ\Þ[˜È

HOˆ
È^ˆ	ÉË™\]Y\ÝYˆ	ØLIÈJKØ[˜Ù[ˆ\Þ[˜È

HOˆ[™Yš[™YKˆÛÙX˜\ÙNˆÂˆÝ\ˆ\Þ[˜È

HOˆ
ÈÝ]\Îˆ	ÚYIËš[\ÎˆÞ[X›ÛÎˆJKˆØ[˜Ù[ˆ\Þ[˜È

HOˆ
ÈÝ]\Îˆ	ÚYIËš[\ÎˆÞ[X›ÛÎˆJKˆÝ]\Îˆ\Þ[˜È

HOˆ
ÈÝ]\Îˆ	ÚYIËš[\ÎˆÞ[X›ÛÎˆJKˆÛX\Žˆ\Þ[˜È

HOˆ
ÈÝ]\Îˆ	ÚYIËš[\ÎˆÞ[X›ÛÎˆJKˆÙX\˜Úˆ\Þ[˜È

HOˆ×KˆÙ]ˆ\Þ[˜È

HOˆ
ÈÞ[X›ÛÎˆ×Kš[\ÎˆÈ	ÜÜ˜ËÚ[™^ÉÎˆÈ[\ÜÎˆÉÜÜ˜ËØ\ÉË	ÜÜ˜ËÝ][ËÉ×HK	ÜÜ˜ËØ\ÉÎˆÈ[\ÜÎˆÉÜÜ˜ËÝ][ËÉ×HK	ÜÜ˜ËÝ][ËÉÎˆÈ[\ÜÎˆ×HK	ÜÜ˜ËÝšY]ËÞ	ÎˆÈ[\ÜÎˆÉÜÜ˜ËØ\É×HHKÝ][™Nˆ×HJBˆKˆÚ]X\NˆÂˆ\Ý[Îˆ\Þ[˜È

HOˆ×KˆÙ][ˆ\Þ[˜È

HOˆ[ˆ\Ý[š[\Îˆ\Þ[˜È

HOˆ×Kˆ\Ý[ÛÛ[Y[Îˆ\Þ[˜È

HOˆ×KˆÜ™X]T[ˆ\Þ[˜È

HOˆ
ßJKˆÜ™X]T™]šY]ÐÛÛ[Y[ˆ\Þ[˜È

HOˆ
ßJKˆÝX›Z]™]šY]Îˆ\Þ[˜È

HOˆ
ßJKˆ\Ý\ÜÝY\Îˆ\Þ[˜È

HOˆ×KˆÙ]\ÜÝYNˆ\Þ[˜È

HOˆ[ˆÜ™X]R\ÜÝYNˆ\Þ[˜È

HOˆ
ßJKˆ\]R\ÜÝYNˆ\Þ[˜È

HOˆ
ßJKˆ\Ý[œÎˆ\Þ[˜È

HOˆ×KˆÙ][Žˆ\Þ[˜È

HOˆ[ˆ\Ý›ØœÎˆ\Þ[˜È

HOˆ×KˆÙ]›Ø“ÙÎˆ\Þ[˜È

HOˆ
ÈÙÎˆ	ÉÈJBˆKˆXYÎˆÂˆÝ\ˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙKY\ÜØYÙNˆ	ÑXYÙÙ\ˆ\È›Ý]˜Z[X›H[ˆ\ÈØ\\™H[š\›Û›Y[‰ÈJKˆ]\ÙNˆ\Þ[˜È

HOˆ[™Yš[™YˆÛÛ[YNˆ\Þ[˜È

HOˆ[™Yš[™YˆÝ\Ý™\Žˆ\Þ[˜È

HOˆ[™Yš[™YˆÝ\[Îˆ\Þ[˜È

HOˆ[™Yš[™YˆÝ\Ý]ˆ\Þ[˜È

HOˆ[™Yš[™YˆÝÜˆ\Þ[˜È

HOˆ[™Yš[™YˆÙ]œ™XZÜÚ[Îˆ\Þ[˜È

HOˆ×Kˆ]˜[X]Nˆ\Þ[˜È

HOˆ
È™\Ý[ˆ	ÉË\œ›ÜŽˆ[JKˆÛ‘]™[ˆ

HOˆ

HOˆßBˆKˆ\™Ø\™NˆÈ]XÝˆ\Þ[˜È

HOˆ
ÈÝ[˜[Pž]\ÎˆNNLÍNL‹œ™YT˜[Pž]\ÎˆŽMMÌŽM‹ÜNˆ	Û[ØÚÈÜIËÛÜ™\ÎˆÜNˆ	Ý[šÛ›ÝÛ‰Ëœ˜[Pž]\Îˆ[JHKˆ›ØÙ\ÜÎˆÈY]šXÜÎˆ\Þ[˜È

HOˆ
ÈÜT\˜Ù[ˆËY[[ÜžPž]\ÎˆŒŒŒMŒJK\Ý›ØÙ\ÜÙ\Îˆ\Þ[˜È

HOˆ×KÝÜ›ØÙ\ÜÎˆ\Þ[˜È

HOˆ[™Yš[™YKˆ[YSXXÚ[™NˆÈ\Ýˆ\Þ[˜È

HOˆ
ÞÈYˆ	ØÜLIË[Y\Ý[\ˆ]K››ÝÊ
KX™[ˆ	ÛX[X[	Ëš[\ÎˆÉÜÜ˜ËÚ[™^É×KÚ^™Pž]\ÎˆLŒKÈYˆ	ØÜL‰Ë[Y\Ý[\ˆ]K››ÝÊ
HHŒX™[ˆ	ØYÙ[Y]	Ëš[\ÎˆÉÜÜ˜ËØ\É×KÚ^™Pž]\ÎˆWJKÜ™X]Nˆ\Þ[˜È

HOˆ
ßJK™\ÝÜ™Nˆ\Þ[˜È

HOˆ
ßJK™XYˆ\Þ[˜È

HOˆ	ËÊˆ™Y›Ü™H
‹×™^ÜÛÛœÝHW‰ÈKˆÜ[]NˆÈÜ[Žˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙHJKX›\Îˆ\Þ[˜È

HOˆ×KØÚ[XNˆ\Þ[˜È

HOˆ×K]Y\žNˆ\Þ[˜È

HOˆ
È›ÝÜÎˆ×K\œ›ÜŽˆ	ÔÔS]H\È›Ý]˜Z[X›H[ˆ\ÈØ\\™H[š\›Û›Y[‰ÈJHKˆ™]šY]ÎˆÂˆÝ\ˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙKY\ÜØYÙNˆ	Ô™]šY]È\È›Ý]˜Z[X›H[ˆ\ÈØ\\™H[š\›Û›Y[‰ÈJKˆÝÜˆ\Þ[˜È

HOˆ[™Yš[™YˆØÜ™Y[œÚÝˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙHJKˆÛ‘]™[ˆ

HOˆ

HOˆßBˆKˆ\Ý[™ÎˆÂˆ\ØÛÝ™\Žˆ\Þ[˜È

HOˆ×Kˆ[[ˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙHJKˆ[‘š[Nˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙHJKˆ[“Û™Nˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙHJKˆÛÝ™\˜YÙNˆ\Þ[˜È

HOˆ[ˆKˆZPÛÙ[™ÎˆÈ[Žˆ\Þ[˜È

HOˆ
ÈÚÎˆ˜[ÙHJKØ[˜Ù[ˆ\Þ[˜È

HOˆ[™Yš[™YÛ‘]™[ˆ

HOˆ

HOˆßHKŸB‹ËÈ[žH˜[Y\ÜXÙHÜˆY]ÙYY]\ˆÝ[™\ÛÛ™\ËÛÈØ\\™\È™]™\ˆœ™XZÈYØZ[‹‚˜ÛÛœÝÝX•[™ÈH

HOˆÂˆÛÛœÝ›ˆH\Þ[˜È

HOˆ×Bˆ™]\›ˆ™]È›ÞJ›‹ÂˆÙ]ˆ
Ý›Ü
HOˆ
\[Ùˆ›ÜOOH	ÜÝš[™ÉÈÈ\Þ[˜È

HOˆ×Hˆ[™Yš[™Y
Kˆ\Nˆ

HOˆ›ÛZ\ÙKœ™\ÛÛ™J×JBˆJBŸB˜ÛÛœÝY\[ØÚÈH
\™Ù]
HOˆ™]È›ÞJ\™Ù]ÂˆÙ]
Øš‹Ù^JHÂˆYˆ
\[ÙˆÙ^HOOH	ÜÝš[™ÉÊH™]\›ˆØš–ÚÙ^WBˆYˆ
Ù^H[ˆØšŠHÂˆÛÛœÝ˜[YHHØš–ÚÙ^WBˆ™]\›ˆ˜[YH	‰ˆ\[Ùˆ˜[YHOOH	ÛØš™XÝ	È	‰ˆP\œ˜^Kš\Ð\œ˜^J˜[YJHÈY\[ØÚÊ˜[YJHˆ˜[YBˆBˆ™]\›ˆÝX•[™Ê
BˆBŸJBÚ[™ÝË˜ÛÛY]›ÝÈHY\[ØÚÊÚ[™ÝË˜ÛÛY]›ÝÊBžHÈÚ[™ÝË›ØØ[ÝÜ˜YÙKœÙ]][J	ØÛÛY]›ÝË›Û˜›Ø\™[™ËŒIË	ÙÛ™IÊHHØ]ÚÈÊˆYÛ›Ü™H
‹ÈB