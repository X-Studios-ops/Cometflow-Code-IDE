import { execSync } from 'node:child_process'
import { statfsSync } from 'node:fs'

export interface HardwareInfo {
  totalRamBytes: number | null
  freeRamBytes: number | null
  freeDiskBytes: number | null
  cpuName: string | null
  cpuCores: number | null
  gpuName: string | null
  vramBytes: number | null
}

export class HardwareService {
  detect(): HardwareInfo {
    if (process.platform !== 'win32') {
      return { totalRamBytes: null, freeRamBytes: null, freeDiskBytes: null, cpuName: null, cpuCores: null, gpuName: null, vramBytes: null }
    }
    const run = (command: string): string => {
      try { return execSync(command, { encoding: 'utf8', timeout: 10000, windowsHide: true }) } catch { return '' }
    }
    const ramOutput = run('wmic OS get TotalVisibleMemorySize,FreePhysicalMemory /value')
    const totalMatch = ramOutput.match(/TotalVisibleMemorySize=(\d+)/)
    const freeMatch = ramOutput.match(/FreePhysicalMemory=(\d+)/)
    const cpuOutput = run('wmic CPU get Name,NumberOfCores /value')
    const cpuNameMatch = cpuOutput.match(/Name=(.+)/)
    const cpuCoresMatch = cpuOutput.match(/NumberOfCores=(\d+)/)
    const gpuOutput = run('wmic PATH Win32_VideoController get Name,AdapterRAM /value')
    const gpuNameMatch = gpuOutput.match(/Name=(.+)/)
    const vramMatch = gpuOutput.match(/AdapterRAM=(\d+)/)
    const freeDiskBytes = (() => {
      try {
        const stats = statfsSync(process.cwd())
        return Number(stats.bavail) * Number(stats.bsize)
      } catch {
        return null
      }
    })()
    return {
      freeDiskBytes,
      totalRamBytes: totalMatch ? Number(totalMatch[1]!) * 1024 : null,
      freeRamBytes: freeMatch ? Number(freeMatch[1]!) * 1024 : null,
      cpuName: cpuNameMatch ? cpuNameMatch[1]!.trim() : null,
      cpuCores: cpuCoresMatch ? Number(cpuCoresMatch[1]!) : null,
      gpuName: gpuNameMatch ? gpuNameMatch[1]!.trim() : null,
      vramBytes: vramMatch ? Number(vramMatch[1]!) : null
    }
  }
}