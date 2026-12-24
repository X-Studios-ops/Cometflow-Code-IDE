import { blake3 } from '@noble/hashes/blake3.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { readFile, readdir, stat } from 'node:fs/promises'
import { join, extname } from 'node:path'
import type { DeployProvider, DeployProgressEvent, DeployResult, DeployState } from '@shared/contracts'
import { fetchWithTimeout } from '../util/timeout'
import type { DeployTokenStore } from './deploy-token-store'

interface DeployServiceOptions {
  tokenStore: DeployTokenStore
  fetchImpl?: typeof fetch
  fetchTimeoutMs?: number
}

interface CollectedFile {
  relativePath: string
  absolutePath: string
}

const POLL_LIMIT = 60
const POLL_DELAY_MS = 2000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function collectFiles(root: string): Promise<CollectedFile[]> {
  const result: CollectedFile[] = []

  async function walk(directory: string, prefix: string): Promise<void> {
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue
      const absolutePath = join(directory, entry.name)
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        await walk(absolutePath, relativePath)
      } else if (entry.isFile()) {
        result.push({ relativePath, absolutePath })
      }
    }
  }

  await walk(root, '')
  return result
}

async function resolveDeployFolder(selected: string | null): Promise<string> {
  if (!selected) throw new Error('Open a folder before deploying.')
  for (const candidate of ['dist', 'build', 'out']) {
    try {
      const info = await stat(join(selected, candidate))
      if (info.isDirectory()) return join(selected, candidate)
    } catch {
      // Try the next candidate.
    }
  }
  return selected
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      error?: { message?: string }
      message?: string
      errors?: { message?: string }[]
    }
    if (typeof data?.error?.message === 'string' && data.error.message.trim()) {
      return data.error.message.trim()
    }
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message.trim()
    }
    if (Array.isArray(data?.errors) && typeof data.errors[0]?.message === 'string' && data.errors[0].message.trim()) {
      return data.errors[0].message.trim()
    }
  } catch {
    // Fall back to status text.
  }
  return `The provider answered with error ${response.status}.`
}

function emitProgress(
  emit: (event: DeployProgressEvent) => void,
  jobId: string,
  provider: DeployProvider,
  state: DeployState,
  message: string,
  url: string | null = null
): void {
  emit({ jobId, provider, state, message, url })
}

function cloudflareHash(buffer: Buffer, relativePath: string): string {
  const extension = extname(relativePath).replace(/^\./, '')
  const input = Buffer.from(buffer.toString('base64') + extension, 'utf8')
  return bytesToHex(blake3(input)).slice(0, 32)
}

function contentTypeFor(pathValue: string): string {
  const extension = extname(pathValue).toLowerCase()
  switch (extension) {
    case '.html':
      return 'text/html'
    case '.css':
      return 'text/css'
    case '.js':
      return 'application/javascript'
    case '.json':
      return 'application/json'
    case '.svg':
      return 'image/svg+xml'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.txt':
      return 'text/plain'
    default:
      return 'application/octet-stream'
  }
}

export class DeployService {
  private readonly fetchImpl: typeof fetch
  private readonly fetchTimeoutMs: number

  constructor(options: DeployServiceOptions) {
    const base = options.fetchImpl ?? fetch
    this.fetchTimeoutMs = options.fetchTimeoutMs ?? 15_000
    this.fetchImpl = ((url: string | URL | Request, init?: RequestInit) =>
      fetchWithTimeout(base, url as string | URL, init ?? {}, this.fetchTimeoutMs)) as typeof fetch
  }

  async verify(provider: DeployProvider, token: string): Promise<{ valid: boolean; message: string }> {
    if (provider === 'vercel') {
      const response = await this.fetchImpl('https://api.vercel.com/v2/user', {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (!response.ok) {
        return { valid: false, message: await readError(response) }
      }
      const data = (await response.json()) as { user?: { name?: string; username?: string; email?: string } }
      const name = data?.user?.name || data?.user?.username || data?.user?.email || 'your account'
      return { valid: true, message: `Verified: ${name}` }
    }

    const response = await this.fetchImpl('https://api.cloudflare.com/client/v4/user', {
      headers: { Authorization: `Bearer ${token}` }
    })
    if (!response.ok) {
      return { valid: false, message: await readError(response) }
    }
    const data = (await response.json()) as { result?: { email?: string; id?: string } }
    const name = data?.result?.email || data?.result?.id || 'your account'
    return { valid: true, message: `Verified: ${name}` }
  }

  async deploy(
    provider: DeployProvider,
    token: string,
    selectedFolder: string | null,
    projectName: string,
    emit: (event: DeployProgressEvent) => void
  ): Promise<DeployResult> {
    const jobId = `deploy-${Date.now()}`
    const folder = await resolveDeployFolder(selectedFolder)
    const name = projectName.trim()
    if (name.length === 0) throw new Error('Enter a project name.')

    emitProgress(emit, jobId, provider, 'preparing', `Uploading folder: ${folder}`)

    if (provider === 'vercel') {
      return this.deployVercel(jobId, token, folder, name, emit)
    }
    return this.deployCloudflare(jobId, token, folder, name, emit)
  }

  private async deployVercel(
    jobId: string,
    token: string,
    folder: string,
    projectName: string,
    emit: (event: DeployProgressEvent) => void
  ): Promise<DeployResult> {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    emitProgress(emit, jobId, 'vercel', 'preparing', 'Preparing the Vercel project…')
    const projectResponse = await this.fetchImpl(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(projectName)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    if (projectResponse.status === 404) {
      const createResponse = await this.fetchImpl('https://api.vercel.com/v9/projects', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: projectName })
      })
      if (!createResponse.ok) throw new Error(await readError(createResponse))
    } else if (!projectResponse.ok) {
      throw new Error(await readError(projectResponse))
    }

    const files = await collectFiles(folder)
    if (files.length === 0) throw new Error('The selected folder has no files to deploy.')

    emitProgress(emit, jobId, 'vercel', 'uploading', `Reading ${files.length} file(s)…`)
    const filePayload = await Promise.all(
      files.map(async (file) => ({
        file: file.relativePath,
        data: (await readFile(file.absolutePath)).toString('base64'),
        encoding: 'base64'
      }))
    )

    emitProgress(emit, jobId, 'vercel', 'uploading', 'Uploading files to Vercel…')
    const deploymentResponse = await this.fetchImpl('https://api.vercel.com/v13/deployments', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: projectName,
        files: filePayload,
        target: 'production',
        projectSettings: { framework: null }
      })
    })
    if (!deploymentResponse.ok) throw new Error(await readError(deploymentResponse))

    const deployment = (await deploymentResponse.json()) as {
      id: string
      url?: string
      readyState?: string
    }
    let readyState = deployment.readyState ?? 'QUEUED'
    let url = deployment.url ?? null

    emitProgress(emit, jobId, 'vercel', 'building', 'Building and deploying…')
    for (let attempt = 0; attempt < POLL_LIMIT; attempt += 1) {
      if (readyState === 'READY' || readyState === 'ERROR' || readyState === 'CANCELED') break
      await sleep(POLL_DELAY_MS)
      const pollResponse = await this.fetchImpl(`https://api.vercel.com/v13/deployments/${deployment.id}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (!pollResponse.ok) throw new Error(await readError(pollResponse))
      const polled = (await pollResponse.json()) as { readyState?: string; url?: string }
      readyState = polled.readyState ?? readyState
      url = polled.url ?? url
      emitProgress(emit, jobId, 'vercel', 'building', `Deployment state: ${readyState}`)
    }

    if (readyState !== 'READY') {
      throw new Error(`The deployment did not finish (state: ${readyState}).`)
    }

    const liveUrl = url ? (url.startsWith('http') ? url : `https://${url}`) : null
    emitProgress(emit, jobId, 'vercel', 'ready', 'Deployment is live.', liveUrl)
    return {
      ok: true,
      provider: 'vercel',
      state: 'ready',
      message: 'Deployment is live.',
      url: liveUrl
    }
  }

  private async deployCloudflare(
    jobId: string,
    token: string,
    folder: string,
    projectName: string,
    emit: (event: DeployProgressEvent) => void
  ): Promise<DeployResult> {
    const apiBase = 'https://api.cloudflare.com/client/v4'

    emitProgress(emit, jobId, 'cloudflare', 'preparing', 'Finding your Cloudflare account…')
    const accountsResponse = await this.fetchImpl(`${apiBase}/accounts`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    if (!accountsResponse.ok) throw new Error(await readError(accountsResponse))
    const accountsData = (await accountsResponse.json()) as { result?: { id: string }[] }
    const accountId = accountsData?.result?.[0]?.id
    if (!accountId) throw new Error('No Cloudflare account was found for this token.')

    const projectResponse = await this.fetchImpl(
      `${apiBase}/accounts/${accountId}/pages/projects/${encodeURIComponent(projectName)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    if (projectResponse.status === 404) {
      const createResponse = await this.fetchImpl(`${apiBase}/accounts/${accountId}/pages/projects`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: projectName })
      })
      if (!createResponse.ok) throw new Error(await readError(createResponse))
    } else if (!projectResponse.ok) {
      throw new Error(await readError(projectResponse))
    }

    const files = await collectFiles(folder)
    if (files.length === 0) throw new Error('The selected folder has no files to deploy.')

    emitProgress(emit, jobId, 'cloudflare', 'preparing', `Hashing ${files.length} file(s)…`)
    const fileEntries = await Promise.all(
      files.map(async (file) => {
        const buffer = await readFile(file.absolutePath)
        return {
          relativePath: file.relativePath,
          buffer,
          hash: cloudflareHash(buffer, file.relativePath)
        }
      })
    )
    const uniqueHashes = [...new Set(fileEntries.map((file) => file.hash))]

    emitProgress(emit, jobId, 'cloudflare', 'uploading', 'Getting an upload token…')
    const uploadTokenResponse = await this.fetchImpl(
      `${apiBase}/accounts/${accountId}/pages/projects/${encodeURIComponent(projectName)}/upload-token`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    if (!uploadTokenResponse.ok) throw new Error(await readError(uploadTokenResponse))
    const uploadTokenData = (await uploadTokenResponse.json()) as { result?: { jwt?: string } }
    const jwt = uploadTokenData?.result?.jwt
    if (!jwt) throw new Error('Cloudflare did not return an upload token.')

    emitProgress(emit, jobId, 'cloudflare', 'uploading', 'Checking which files need uploading…')
    const missingResponse = await this.fetchImpl(`${apiBase}/pages/assets/check-missing`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashes: uniqueHashes })
    })
    if (!missingResponse.ok) throw new Error(await readError(missingResponse))
    const missingData = (await missingResponse.json()) as { result?: string[] }
    const missing = new Set(missingData?.result ?? [])

    const toUpload = fileEntries.filter((file) => missing.has(file.hash))
    if (toUpload.length > 0) {
      emitProgress(emit, jobId, 'cloudflare', 'uploading', `Uploading ${toUpload.length} file(s)…`)
      const uploadBody = toUpload.map((file) => ({
        key: file.hash,
        value: file.buffer.toString('base64'),
        base64: true,
        metadata: { contentType: contentTypeFor(file.relativePath) }
      }))
      const uploadResponse = await this.fetchImpl(`${apiBase}/pages/assets/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(uploadBody)
      })
      if (!uploadResponse.ok) throw new Error(await readError(uploadResponse))
    }

    emitProgress(emit, jobId, 'cloudflare', 'uploading', 'Registering uploaded files…')
    const upsertResponse = await this.fetchImpl(`${apiBase}/pages/assets/upsert-hashes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashes: uniqueHashes })
    })
    if (!upsertResponse.ok) throw new Error(await readError(upsertResponse))

    emitProgress(emit, jobId, 'cloudflare', 'building', 'Creating the Cloudflare Pages deployment…')
    const manifest: Record<string, string> = {}
    for (const file of fileEntries) {
      manifest[`/${file.relativePath}`] = file.hash
    }

    const form = new FormData()
    form.append('manifest', JSON.stringify(manifest))

    const deployResponse = await this.fetchImpl(
      `${apiBase}/accounts/${accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form
      }
    )
    if (!deployResponse.ok) throw new Error(await readError(deployResponse))
    const deployData = (await deployResponse.json()) as { result?: { id: string; url?: string } }
    const deploymentId = deployData?.result?.id
    if (!deploymentId) throw new Error('Cloudflare did not return a deployment id.')

    let url = deployData?.result?.url ?? null
    let status = 'active'
    for (let attempt = 0; attempt < POLL_LIMIT; attempt += 1) {
      if (status === 'success' || status === 'failure' || status === 'failed') break
      await sleep(POLL_DELAY_MS)
      const pollResponse = await this.fetchImpl(
        `${apiBase}/accounts/${accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments/${deploymentId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!pollResponse.ok) throw new Error(await readError(pollResponse))
      const polled = (await pollResponse.json()) as {
        result?: { url?: string; latest_stage?: { status?: string } }
      }
      url = polled?.result?.url ?? url
      status = polled?.result?.latest_stage?.status ?? status
      emitProgress(emit, jobId, 'cloudflare', 'building', `Deployment state: ${status}`)
    }

    if (status !== 'success') {
      throw new Error(`The deployment did not finish (state: ${status}).`)
    }

    const liveUrl = url ? (url.startsWith('http') ? url : `https://${url}`) : `https://${projectName}.pages.dev`
    emitProgress(emit, jobId, 'cloudflare', 'ready', 'Deployment is live.', liveUrl)
    return {
      ok: true,
      provider: 'cloudflare',
      state: 'ready',
      message: 'Deployment is live.',
      url: liveUrl
    }
  }
}