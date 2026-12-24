import { readFileSync } from 'node:fs'

const RT_ICON = 3
const RT_GROUP_ICON = 14

function u16(bytes, offset) {
  return bytes.readUInt16LE(offset)
}

function u32(bytes, offset) {
  return bytes.readUInt32LE(offset)
}

/** Returns the resource type IDs in the PE resource directory. */
function readResourceTypes(bytes) {
  if (bytes.length < 64 || bytes.toString('ascii', 0, 2) !== 'MZ') {
    throw new Error('not a PE file (missing MZ header)')
  }

  const peOffset = u32(bytes, 0x3c)
  if (bytes.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') {
    throw new Error('not a PE file (missing PE signature)')
  }

  const coff = peOffset + 4
  const sectionCount = u16(bytes, coff + 2)
  const optionalSize = u16(bytes, coff + 16)
  const optional = coff + 20
  const magic = u16(bytes, optional)
  const isPe32Plus = magic === 0x20b
  if (magic !== 0x10b && !isPe32Plus) {
    throw new Error(`unsupported optional header magic 0x${magic.toString(16)}`)
  }

  const dataDirectories = optional + (isPe32Plus ? 112 : 96)
  const resourceEntry = dataDirectories + 2 * 8
  const resourceRva = u32(bytes, resourceEntry)
  const resourceSize = u32(bytes, resourceEntry + 4)
  if (resourceRva === 0 || resourceSize === 0) {
    throw new Error('PE file has no resource directory')
  }

  const sections = []
  const sectionTable = optional + optionalSize
  for (let index = 0; index < sectionCount; index += 1) {
    const entry = sectionTable + index * 40
    sections.push({
      virtualAddress: u32(bytes, entry + 12),
      virtualSize: u32(bytes, entry + 8),
      rawSize: u32(bytes, entry + 16),
      rawOffset: u32(bytes, entry + 20)
    })
  }

  const rvaToOffset = (rva) => {
    for (const section of sections) {
      const span = Math.max(section.virtualSize, section.rawSize)
      if (rva >= section.virtualAddress && rva < section.virtualAddress + span) {
        return section.rawOffset + (rva - section.virtualAddress)
      }
    }
    throw new Error(`RVA 0x${rva.toString(16)} is not inside any section`)
  }

  const root = rvaToOffset(resourceRva)
  const named = u16(bytes, root + 12)
  const ids = u16(bytes, root + 14)
  const types = []
  for (let index = 0; index < named + ids; index += 1) {
    const entry = root + 16 + index * 8
    const name = u32(bytes, entry)
    if ((name & 0x80000000) === 0) types.push(name)
  }
  return types
}

const paths = process.argv.slice(2)
if (paths.length === 0) {
  console.error('Usage: node scripts/check-exe-icon.mjs <path-to-exe> [...]')
  process.exit(2)
}

let failed = false
for (const path of paths) {
  try {
    const types = readResourceTypes(readFileSync(path))
    const groups = types.filter((type) => type === RT_GROUP_ICON).length
    const icons = types.filter((type) => type === RT_ICON).length
    if (groups === 0 || icons === 0) {
      throw new Error(`missing icon resources (RT_GROUP_ICON=${groups}, RT_ICON=${icons})`)
    }
    console.log(`Icon OK: ${path} has ${groups} icon group(s) and ${icons} icon image(s).`)
  } catch (error) {
    failed = true
    console.error(`Icon FAILED: ${path}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

if (failed) process.exit(1)
