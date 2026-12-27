import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const partsDir = path.join(root, 'scripts', 'app-test')
const parts = fs.existsSync(partsDir)
  ? fs.readdirSync(partsDir)
      .filter((name) => /^part-\d+\.mjs$/.test(name))
      .sort()
  : []

if (parts.length === 0) {
  console.error('App test body is not available: no part files found under scripts/app-test/.')
  process.exit(1)
}

let code = ''
for (const name of parts) {
  try {
    code += fs.readFileSync(path.join(partsDir, name), 'utf8')
  } catch (err) {
    console.error(`Failed to read ${name}: ${err.message}`)
    process.exit(1)
  }
}

if (!code.includes('App test finished')) {
  console.error('App test body is incomplete: missing "App test finished" marker.')
  process.exit(1)
}

const tmp = path.join(root, 'scripts', '.app-test-run.mjs')
fs.writeFileSync(tmp, code)

let status = 0
try {
  execFileSync(process.execPath, [tmp], { stdio: 'inherit', cwd: root })
} catch (err) {
  status = typeof err.status === 'number' ? err.status : 1
} finally {
  try { fs.rmSync(tmp, { force: true }) } catch { /* ignore cleanup errors */ }
}
process.exitCode = status
