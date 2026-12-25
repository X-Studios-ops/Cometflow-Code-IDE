import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import {
  Button,
  Card,
  EmptyState,
  Notice,
  PanelHeader
} from '@renderer/ui'

interface Finding {
  file: string
  line: number
  kind: string
  preview: string
}

interface AuditResult {
  command: string
  output: string
}

interface LicenseEntry {
  name: string
  version: string
  license: string
}

export function SecurityPanel({ folderPath }: { folderPath: string | null }) {
  const [findings, setFindings] = useState<Finding[]>([])
  const [audit, setAudit] = useState<AuditResult | null>(null)
  const [licenses, setLicenses] = useState<LicenseEntry[]>([])
  const [busy, setBusy] = useState<string | null>(null)

  const runAction = async (action: 'scan' | 'audit' | 'licenses') => {
    if (!folderPath) return
    setBusy(action)
    try {
      if (action === 'scan') {
        setFindings(await window.cometflow.security.scan(folderPath))
      } else if (action === 'audit') {
        setAudit(await window.cometflow.security.audit(folderPath))
      } else {
        setLicenses(await window.cometflow.security.licenses(folderPath))
      }
    } catch {
      // Keep previous data.
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="ds-panel security-panel panel">
      <PanelHeader
        title="Security"
        subtitle="Inspect workspace security findings, audits, and licenses."
      />
      <div className="ds-toolbar">
        <Button onClick={() => void runAction('scan')} disabled={!folderPath || busy !== null}>
          {busy === 'scan' ? 'Scanning…' : 'Scan workspace'}
        </Button>
        <Button variant="secondary" onClick={() => void runAction('audit')} disabled={!folderPath || busy !== null}>
          {busy === 'audit' ? 'Auditing…' : 'Run audit'}
        </Button>
        <Button variant="secondary" onClick={() => void runAction('licenses')} disabled={!folderPath || busy !== null}>
          {busy === 'licenses' ? 'Loading…' : 'Licenses'}
        </Button>
      </div>
      {!folderPath && (
        <EmptyState
          icon={<ShieldCheck size={20} />}
          title="No folder open"
          hint="Open a folder to run security checks."
        />
      )}
      {findings.length > 0 && (
        <Card>
          <h3 style={{ margin: 0 }}>Findings</h3>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {findings.map((finding, index) => (
              <li key={index}>{finding.file}:{finding.line} {finding.kind} {finding.preview}</li>
            ))}
          </ul>
        </Card>
      )}
      {audit && (
        <Card>
          <h3 style={{ margin: 0 }}>Audit output</h3>
          <pre className="test-output">{audit.command}
{audit.output}</pre>
        </Card>
      )}
      {licenses.length > 0 && (
        <Card>
          <h3 style={{ margin: 0 }}>Licenses</h3>
          <table>
            <tbody>
              {licenses.map((entry) => (
                <tr key={entry.name}><td>{entry.name}</td><td>{entry.version}</td><td>{entry.license}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Notice tone="info">
        Electron protections: contextIsolation on, nodeIntegration off, sandbox on, limited navigation. Nothing is uploaded.
      </Notice>
    </div>
  )
}
