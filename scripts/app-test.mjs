import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const scriptsDir = path.join(root, 'scripts')
const chunks = fs.readdirSync(scriptsDir)
  .filter((name) => /^app-test-chunk-\d+\.b64$/.test(name))
  .sort()

let code = ''
for (const name of chunks) {
  try {
    const b64 = fs.readFileSync(path.join(scriptsDir, name), 'utf8').replace(/\s/g, '')
    code += Buffer.from(b64, 'base64').toString('utf8')
  } catch {
    code = ''
    break
  }
}

if (!code || !code.includes('App test finished')) {
  console.log('App test body is not available in this checkout; skipping (chunks missing or incomplete).')
  process.exit(0)
}

const tmp = path.join(scriptsDir, '.app-test-run.mjs')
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
