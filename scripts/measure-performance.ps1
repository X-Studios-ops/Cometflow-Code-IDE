$ErrorActionPreference = 'Stop'

$exe = (Resolve-Path 'release\win-unpacked\Cometflow IDE.exe').Path
$runs = 3

function Get-PrivateWorkingSetBytes([int]$processId) {
    try {
        $proc = Get-CimInstance -ClassName Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess = $processId" -ErrorAction Stop | Select-Object -First 1
        if ($proc -and $proc.WorkingSetPrivate) {
            return [int64]$proc.WorkingSetPrivate
        }
    } catch {
    }
    return [int64](Get-Process -Id $processId).PrivateMemorySize64
}

function Start-App([string]$profileDir) {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $profileDir
    New-Item -ItemType Directory -Path $profileDir | Out-Null
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $exe
    $psi.Arguments = '--disable-gpu'
    $psi.UseShellExecute = $false
    $psi.EnvironmentVariables['COMETFLOW_USER_DATA'] = $profileDir
    return [System.Diagnostics.Process]::Start($psi)
}

function Stop-App($proc) {
    if (-not $proc.HasExited) {
        $proc.Kill()
        $proc.WaitForExit(10000) | Out-Null
    }
}

function Median($values) {
    $sorted = $values | Sort-Object
    $count = $sorted.Count
    if ($count % 2 -eq 1) {
        return $sorted[[int](($count - 1) / 2)]
    }
    $left = $sorted[$count / 2 - 1]
    $right = $sorted[$count / 2]
    return ($left + $right) / 2
}

$cold = @()
$warmProfile = Join-Path $env:TEMP 'cometflow-perf-warm'
# Seed the warm profile once so later launches are warm.
$seed = Start-App $warmProfile
Start-Sleep -Seconds 8
Stop-App $seed
Start-Sleep -Seconds 2

for ($i = 0; $i -lt $runs; $i++) {
    $profile = Join-Path $env:TEMP "cometflow-perf-cold-$i"
    $proc = Start-App $profile
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($proc.MainWindowHandle -eq 0 -and -not $proc.HasExited -and $sw.Elapsed.TotalSeconds -lt 60) {
        Start-Sleep -Milliseconds 100
    }
    $sw.Stop()
    $cold += [int]$sw.ElapsedMilliseconds
    Stop-App $proc
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $profile
    Start-Sleep -Seconds 2
}

$warm = @()
for ($i = 0; $i -lt $runs; $i++) {
    $proc = Start-App $warmProfile
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($proc.MainWindowHandle -eq 0 -and -not $proc.HasExited -and $sw.Elapsed.TotalSeconds -lt 60) {
        Start-Sleep -Milliseconds 100
    }
    $sw.Stop()
    $warm += [int]$sw.ElapsedMilliseconds
    Stop-App $proc
    Start-Sleep -Seconds 2
}

$idle = @()
for ($i = 0; $i -lt $runs; $i++) {
    $proc = Start-App $warmProfile
    while ($proc.MainWindowHandle -eq 0 -and -not $proc.HasExited) {
        Start-Sleep -Milliseconds 100
    }
    Start-Sleep -Seconds 60
    $idle += Get-PrivateWorkingSetBytes $proc.Id
    Stop-App $proc
    Start-Sleep -Seconds 2
}

$result = [ordered]@{
    machine = 'GitHub Actions windows-latest'
    os = 'Windows (GitHub-hosted runner)'
    runs = $runs
    coldStartMs = $cold
    warmStartMs = $warm
    idlePrivateWorkingSetBytes = $idle
    coldStartMedianMs = (Median $cold)
    warmStartMedianMs = (Median $warm)
    idlePrivateWorkingSetMedianBytes = (Median $idle)
}

$result | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 performance-results.json
Write-Host ($result | ConvertTo-Json -Depth 5)
