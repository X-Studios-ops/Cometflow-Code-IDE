import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function crc32(data: Buffer): number {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

type PngInfo = { width: number; height: number; imageData: Buffer }

/** Reads a complete PNG and checks the signature, every chunk CRC, and IDAT inflate. */
function readPng(data: Buffer, label: string): PngInfo {
  expect(data.subarray(0, 8).equals(PNG_SIGNATURE), `${label}: PNG signature`).toBe(true)

  let offset = 8
  let width = 0
  let height = 0
  let sawIhdr = false
  let sawIend = false
  const idat: Buffer[] = []

  while (offset < data.length) {
    expect(offset + 12, `${label}: chunk header at byte ${offset}`).toBeLessThanOrEqual(data.length)
    const length = data.readUInt32BE(offset)
    const type = data.toString('ascii', offset + 4, offset + 8)
    const end = offset + 12 + length
    expect(end, `${label}: ${type} chunk fits in file`).toBeLessThanOrEqual(data.length)

    const crcInput = data.subarray(offset + 4, offset + 8 + length)
    const expectedCrc = data.readUInt32BE(offset + 8 + length)
    expect(crc32(crcInput), `${label}: CRC of ${type} chunk`).toBe(expectedCrc)

    if (type === 'IHDR') {
      expect(length, `${label}: IHDR length`).toBe(13)
      width = data.readUInt32BE(offset + 8)
      height = data.readUInt32BE(offset + 12)
      sawIhdr = true
    } else if (type === 'IDAT') {
      idat.push(data.subarray(offset + 8, offset + 8 + length))
    } else if (type === 'IEND') {
      expect(length, `${label}: IEND length`).toBe(0)
      sawIend = true
      expect(end, `${label}: no bytes after IEND`).toBe(data.length)
    }

    offset = end
  }

  expect(sawIhdr, `${label}: IHDR present`).toBe(true)
  expect(sawIend, `${label}: IEND present`).toBe(true)
  expect(idat.length, `${label}: IDAT chunks present`).toBeGreaterThan(0)

  const imageData = inflateSync(Buffer.concat(idat))
  expect(imageData.length, `${label}: IDAT inflates to pixel data`).toBeGreaterThan(0)
  return { width, height, imageData }
}

type IcoFrame = { width: number; height: number; bytes: Buffer }

/** Reads ICO entries and checks that every frame stays inside the file. */
function readIco(data: Buffer): IcoFrame[] {
  expect(data.length).toBeGreaterThanOrEqual(6)
  expect(data.readUInt16LE(0), 'ICO reserved field').toBe(0)
  expect(data.readUInt16LE(2), 'ICO type is icon').toBe(1)
  const count = data.readUInt16LE(4)
  expect(count, 'ICO frame count').toBeGreaterThan(0)
  expect(data.length, 'ICO directory fits in file').toBeGreaterThanOrEqual(6 + count * 16)

  const frames: IcoFrame[] = []
  const ranges: Array<{ start: number; end: number }> = []
  for (let index = 0; index < count; index += 1) {
    const entry = 6 + index * 16
    const width = data[entry] === 0 ? 256 : (data[entry] ?? 0)
    const height = data[entry + 1] === 0 ? 256 : (data[entry + 1] ?? 0)
    const size = data.readUInt32LE(entry + 8)
    const offset = data.readUInt32LE(entry + 12)

    expect(size, `ICO frame ${index}: size`).toBeGreaterThanOrEqual(256)
    expect(offset, `ICO frame ${index}: offset`).toBeGreaterThanOrEqual(6 + count * 16)
    expect(offset + size, `ICO frame ${index}: stays inside file`).toBeLessThanOrEqual(data.length)
    ranges.push({ start: offset, end: offset + size })
    frames.push({ width, height, bytes: data.subarray(offset, offset + size) })
  }

  ranges.sort((a, b) => a.start - b.start)
  for (let index = 1; index < ranges.length; index += 1) {
    const previous = ranges[index - 1]
    const current = ranges[index]
    if (previous && current) {
      expect(current.start, `ICO frame ${index}: no overlap`).toBeGreaterThanOrEqual(previous.end)
    }
  }

  return frames
}

describe('app icon assets', () => {
  it('build/icon.png is a complete PNG of at least 256x256', () => {
    const png = readFileSync(resolve(process.cwd(), 'build/icon.png'))
    const info = readPng(png, 'build/icon.png')
    expect(info.width).toBeGreaterThanOrEqual(256)
    expect(info.height).toBeGreaterThanOrEqual(256)
  })

  it('build/icon.ico has valid PNG frames with no tiny garbage entries', () => {
    const ico = readFileSync(resolve(process.cwd(), 'build/icon.ico'))
    const frames = readIco(ico)

    expect(frames.length).toBe(6)
    for (const [index, frame] of frames.entries()) {
      expect(
        frame.bytes.subarray(0, 8).equals(PNG_SIGNATURE),
        `ICO frame ${index}: PNG signature`
      ).toBe(true)
      const info = readPng(frame.bytes, `build/icon.ico frame ${index}`)
      expect(info.width, `ICO frame ${index}: width`).toBe(frame.width)
      expect(info.height, `ICO frame ${index}: height`).toBe(frame.height)
    }

    const sizes = frames.map((frame) => frame.width).sort((a, b) => a - b)
    expect(sizes).toEqual([16, 32, 48, 64, 128, 256])
  })

  it('wires the Windows icon into electron-builder and the main window', () => {
    const builder = readFileSync(resolve(process.cwd(), 'electron-builder.yml'), 'utf8')
    expect(builder).toMatch(/win:\s*\n\s+icon: build\/icon\.ico/)
    expect(builder).toContain('from: build/icon.ico')

    const windowSource = readFileSync(
      resolve(process.cwd(), 'src/main/app-shell/window.ts'),
      'utf8'
    )
    expect(windowSource).toContain("join(process.resourcesPath, 'icon.ico')")
    expect(windowSource).toContain("join(app.getAppPath(), 'build', 'icon.ico')")
  })
})
