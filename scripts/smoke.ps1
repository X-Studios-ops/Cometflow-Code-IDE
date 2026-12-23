$ErrorActionPreference = 'Stop'

$exe = (Resolve-Path 'release\win-unpacked\Cometflow IDE.exe').Path
$profile = Join-Path $env:TEMP 'cometflow-smoke'

function Stop-App($proc) {
    if ($proc -and -not $proc.HasExited) {
        $proc.Kill()
        $proc.WaitForExit(10000) | Out-Null
    }
}

Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $profile
New-Item -ItemType Directory -Path $profile | Out-Null

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = '--disable-gpu'
$psi.UseShellExecute = $false
$psi.EnvironmentVariables['COMETFLOW_USER_DATA'] = $profile
$proc = [System.Diagnostics.Process]::Start($psi)

$sw = [System.Diagnostics.Stopwatch]::StartNew()
while ($proc.MainWindowHandle -eq 0 -and -not $proc.HasExited -and $sw.Elapsed.TotalSeconds -lt 60) {
    Start-Sleep -Milliseconds 200
}

if ($proc.HasExited) {
    Stop-App $proc
    throw "Smoke FAILED: app exited early with code $($proc.ExitCode)"
}
if ($proc.MainWindowHandle -eq 0) {
    Stop-App $proc
    throw 'Smoke FAILED: editor window never opened'
}

Write-Host "Smoke OK: main window handle $($proc.MainWindowHandle)"
Stop-App $proc
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $profile
