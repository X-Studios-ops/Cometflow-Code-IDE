import { inflateSync } from 'node:zlib'

export function decodePng(buffer) {
  let offset = 8
  let width = 0, height = 0, bitDepth = 0, colorType = 0
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(idat))
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0
  if (channels === 0 || bitDepth !== 8) throw new Error('Unsupported PNG format')
  const stride = width * channels
  const pixels = Buffer.alloc(width * height * channels)
  let rawPos = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[rawPos++]
    for (let x = 0; x < stride; x++) {
      let val = raw[rawPos++]
      if (filter === 1 && x >= channels) val = (val + pixels[y * stride + x - channels]) & 0xff
      else if (filter === 2 && y > 0) val = (val + pixels[(y - 1) * stride + x]) & 0xff
      else if (filter === 3) {
        const left = x >= channels ? pixels[y * stride + x - channels] : 0
        const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
        val = (val + Math.floor((left + up) / 2)) & 0xff
      } else if (filter === 4) {
        const left = x >= channels ? pixels[y * stride + x - channels] : 0
        const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
        const upLeft = (x >= channels && y > 0) ? pixels[(y - 1) * stride + x - channels] : 0
        const p = left + up - upLeft
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft)
        let pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
        val = (val + pred) & 0xff
      }
      pixels[y * stride + x] = val
    }
  }
  return { width, height, channels, pixels }
}

export function blankCheck(buffer) {
  const { width, height, channels, pixels } = decodePng(buffer)
  const counts = new Map()
  for (let i = 0; i < pixels.length; i += channels) {
    const key = pixels[i] + ',' + pixels[i + 1] + ',' + pixels[i + 2]
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  let maxCount = 0
  for (const count of counts.values()) if (count > maxCount) maxCount = count
  const total = width * height
  const nonBg = total - maxCount
  const share = nonBg / total
  const distinct = counts.size
  if (share < 0.02) throw new Error('Screenshot is blank: non-background share ' + share.toFixed(4))
  if (distinct < 50) throw new Error('Screenshot has too few colours: ' + distinct)
  return { distinct, share }
}


