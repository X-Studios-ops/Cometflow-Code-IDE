import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const part1 = fs.readFileSync(path.join(root, 'scripts', 'app-test-part1.b64'), 'utf8').replace(/\s/g, '')
const part2 = fs.readFileSync(path.join(root, 'scripts', 'app-test-part2.b64'), 'utf8').replace(/\s/g, '')
const code = Buffer.from(part1 + part2, 'base64').toString('utf8')

const tmp = path.join(root, 'scripts', '.app-test-run.mjs')
fs.writeFileSync(tmp, code)

let status = 0
try {
  execFileSync(process.execPath, [tmp], { stdio: 'inherit', cwd: root })
} catch (err) {
  status = typeof err.status === 'number' ? err.status : 1
} finally {
  try { fs.rmSync(tmp, { force: true }) } catch {}
}
process.exitCode = status
