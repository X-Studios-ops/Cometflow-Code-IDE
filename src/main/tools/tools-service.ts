import { execSync } from 'node:child_process'

export interface ToolStatus { name: string; available: boolean; version: string | null; installHint: string }

export class ToolsService {
  detect(): ToolStatus[] {
    const check = (name: string, command: string, hint: string): ToolStatus => {
      try {
        // Some tools print their version to stderr, for example `ssh -V`.
        const output = execSync(`${command} 2>&1`, { encoding: 'utf8', timeout: 5000, windowsHide: true })
        const version = output.trim().split(/\r?\n/)[0] ?? null
        if (!version) throw new Error('No version output.')
        return { name, available: true, version, installHint: hint }
      } catch {
        return { name, available: false, version: null, installHint: hint }
      }
    }
    return [
      check('Docker', 'docker --version', 'Install Docker Desktop.'),
      check('Docker Compose', 'docker compose version', 'Install Docker Desktop.'),
      check('WSL', 'wsl --version', 'Enable WSL in Windows features.'),
      check('SSH', 'ssh -V', 'Install OpenSSH client.'),
      check('SFTP', 'sftp -V', 'Install OpenSSH client.')
    ]
  }
}