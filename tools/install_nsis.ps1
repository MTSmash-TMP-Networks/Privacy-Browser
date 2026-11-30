# SPDX-License-Identifier: MIT
# Use the runner's existing compiler or its normal Chocolatey package source.
# A package manager exit code alone is insufficient: verify the executable.
$ErrorActionPreference = 'Stop'
function Find-Nsis {
    $candidates = @(
        (Join-Path ${env:ProgramFiles(x86)} 'NSIS\makensis.exe'),
        (Join-Path $env:ProgramFiles 'NSIS\makensis.exe')
    )
    $found = $candidates | Where-Object {
        Test-Path -LiteralPath $_ -PathType Leaf
    } | Select-Object -First 1
    if ($found) { return $found }
    $command = Get-Command makensis.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command -and (Test-Path -LiteralPath $command.Source -PathType Leaf)) {
        return $command.Source
    }
    return $null
}

$nsis = Find-Nsis
$delays = @(15, 30, 60)
for ($attempt = 1; !$nsis -and $attempt -le 4; $attempt++) {
    Write-Host "Installing NSIS via Chocolatey (attempt $attempt/4)"
    try {
        & choco install nsis -y --no-progress --execution-timeout=180
        $exitCode = $LASTEXITCODE
    } catch {
        Write-Warning "Chocolatey invocation failed: $($_.Exception.Message)"
        $exitCode = -1
    }
    $nsis = Find-Nsis
    if ($exitCode -ne 0) {
        Write-Warning "Chocolatey returned exit code $exitCode"
    }
    if (!$nsis -and $attempt -lt 4) {
        $delay = $delays[$attempt - 1]
        Write-Warning "NSIS compiler unavailable. Retrying in $delay seconds."
        Start-Sleep -Seconds $delay
    }
}
if (!$nsis -or !(Test-Path -LiteralPath $nsis -PathType Leaf)) {
    throw 'NSIS compiler unavailable after four installation attempts; check the Chocolatey feed.'
}
& $nsis /VERSION
if ($LASTEXITCODE -ne 0) {
    throw 'NSIS compiler version check failed'
}
"MAKENSIS=$nsis" | Out-File -FilePath $env:GITHUB_ENV -Append -Encoding utf8
