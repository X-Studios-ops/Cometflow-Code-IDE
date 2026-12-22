import { useState } from 'react'
import './security-panel.css'

export function SecurityPanel({ folderPath }: { folderPath: string | null }) {
  const [findings, setFindings] = useState<{ file: string; line: number; kind: string; preview: string }[]>([])
  const [audit, setAudit] = useState<{ command: string; output: string } | null>(null)
  const [licenses, setLicenses] = useState<{ name: string; version: string; license: string }[]>([])

  return (
    <div className="security-panel">
      <h2>Security</h2>
      <div className='security-panel__actions'>
      <button type="button" disabled={!folderPath} onClick={async () => setFindings(await window.cometflow.security.scan(folderPath!))}>Scan workspace</button>
      <button type="button" disabled={!folderPath} onClick={async () => setAudit(await window.cometflow.security.audit(folderPath!))}>Run audit</button>
      <button type="button" disabled={!folderPath} onClick={async () => setLicenses(await window.cometflow.security.licenses(folderPath!))}>Licenses</button>
      </div>
      {audit && <pre className="test-output">{audit.command}\n{audit.output}</pre>}
      <ul>
        {findings.map((finding, index) => (
          <li key={index}>{finding.file}:{finding.line} {finding.kind} {finding.preview}</li>
        ))}
      </ul>
      <table>
        <tbody>
          {licenses.map((entry) => (
            <tr key={entry.name}><td>{entry.name}</td><td>{entry.version}</td><td>{entry.license}</td></tr>
          ))}
        </tbody>
      </table>
      <p>Electron protections: contextIsolation on, nodeIntegration off, sandbox on, limited navigation. Nothing is uploaded.</p>
    </div>
  )
}