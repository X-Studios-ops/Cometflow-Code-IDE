// The end-to-end test body is kept as text parts under scripts/app-test/ and joined
// here at run time. Those parts are fragments, not standalone modules, so eslint
// ignores them; this loader joins them, parses the joined code and only then runs
// it. `npm run test:app -- --check` joins and parses without launching the app.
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
    code += fs.readFileSync(path.join(partsDir, name), 'utf8') + '\n'
  } catch (err) {
    console.error(`Failed to read ${name}: ${err.message}`)
    process.exit(1)
  }
}

const stepCount = (code.match(/await runStep\(/g) ?? []).length
if (!code.includes('App test finished') || stepCount < 29) {
  console.error(`App test body is incomplete: ${stepCount} steps found and no finish marker.`)
  process.exit(1)
}

const tmp = path.join(root, 'scripts', '.app-test-run.mjs')
fs.writeFileSync(tmp, code)

try {
  execFileSync(process.execPath, ['--check', tmp], { stdio: 'inherit', cwd: root })
} catch {
  console.error('App test body does not parse as JavaScript.')
  fs.rmSync(tmp, { force: true })
  process.exit(1)
}

if (process.argv.includes('--check')) {
  fs.rmSync(tmp, { force: true })
  console.log(`App test body is complete: ${parts.length} parts, ${stepCount} steps, ${code.length} bytes.`)
  process.exit(0)
}

let status = 0
try {
  execFileSync(process.execPath, [tmp], { stdio: 'inherit', cwd: root })
} catch (err) {
  status = typeof err.status === 'number' ? err.status : 1
} finally {
  try { fs.rmSync(tmp, { force: true }) } catch { /* ignore cleanup errors */ }
}
process.exitCode = status
