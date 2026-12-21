import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'

const dir = process.argv[2] || 'docs/screenshots'
const MIN_BYTES = 20 * 1024
const MIN_SHARE = 0.05

function readPng(path) {
  const data = readFileSync(path)
  if (data.length < MIN_BYTES) {
    throw new Error(`${path}: file is ${data.length} bytes, below ${MIN_BYTES} bytes`)
  }
  if (data[0] !== 0x89 || data[1] !== 0x50 || data[2] !== 0x4e || data[3] !== 0x47) {
    throw new Error(`${path}: not a PNG file`)
  }
  let off = 8
  let width = 0, height = 0, colorType = 0
  const idat = []
  while (off < data.length) {
    const len = data.readUInt32BE(off)
    const type = data.toString('ascii', off + 4, off + 8)
    const chunk = data.subarray(off + 8, off + 8 + len)
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0)
      height = chunk.readUInt32BE(4)
      colorType = chunk[9]
    } else if (type === 'IDAT') {
      idat.push(chunk)
    } else if (type === 'IEND') {
      break
    }
    off += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 3
  const stride = width * bpp
  const prev = Buffer.alloc(stride)
  let nonBlank = 0
  let total = 0
  let i = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[i]; i += 1
    const row = Buffer.from(raw.subarray(i, i + stride)); i += stride
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? row[x - bpp] : 0
      const up = prev[x]
      const ul = x >= bpp ? prev[x - bpp] : 0
      if (filter === 1) row[x] = (row[x] + left) & 0xff
      else if (filter === 2) row[x] = (row[x] + up) & 0xff
      else if (filter === 3) row[x] = (row[x] + ((left + up) >> 1)) & 0xff
      else if (filter === 4) {
        const p = left + up - ul
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - ul)
        const pr = pa <= pb && pa <= pc ? left : (pb <= pc ? up : ul)
        row[x] = (row[x] + pr) & 0xff
      }
    }
    row.copy(prev)
    for (let x = 0; x < width; x++) {
      total += 1
      const o = x * bpp
      const r = colorType === 0 ? row[o] : row[o]
      const g = colorType === 0 ? row[o] : row[o + 1]
      const b = colorType === 0 ? row[o] : row[o + 2]
      if (!(r > 245 && g > 245 && b > 245)) nonBlank += 1
    }
  }
  const share = total ? nonBlank / total : 0
  if (share < MIN_SHARE) {
    throw new Error(`${path}: only ${(share * 100).toFixed(2)}% non-white pixels (need >= ${MIN_SHARE * 100}%)`)
  }
  return { path, bytes: data.length, width, height, nonBlank, total, share }
}

const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.png')).sort()
if (files.length === 0) {
  console.error(`No PNG files found in ${dir}`)
  process.exit(1)
}
let failed = false
for (const f of files) {
  const p = join(dir, f)
  try {
    const r = readPng(p)
    console.log(`${f}: ${r.width}x${r.height}, ${r.bytes} bytes, ${r.nonBlank}/${r.total} non-white (${(r.share * 100).toFixed(2)}%) OK`)
  } catch (e) {
    failed = true
    console.error(`FAIL ${e.message}`)
  }
}
if (failed) process.exit(1)
console.log(`Checked ${files.length} PNG(s) in ${dir}: all passed.`)
