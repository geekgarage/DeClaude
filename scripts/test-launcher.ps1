param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Folder).Path
$exe = Join-Path $root 'DeClaude.exe'
$version = (Get-Content -LiteralPath "$root\package.json" -Raw | ConvertFrom-Json).version
$info = (Get-Item -LiteralPath $exe).VersionInfo
if ($info.ProductName -ne 'DeClaude' -or $info.ProductVersion -ne "$version.0" -or $info.FileVersion -ne "$version.0") {
    throw 'Unexpected launcher metadata'
}
if (Test-Path -LiteralPath "$root\Start DeClaude.cmd") { throw 'Unexpected legacy launcher' }
function Test-LauncherExit([int]$expected) {
    $proc = Start-Process -FilePath $exe -ArgumentList '--smoke-test' -PassThru -WindowStyle Hidden
    if (!$proc.WaitForExit(90000)) { throw 'Launcher timed out' }
    if ($proc.ExitCode -ne $expected) { throw "Expected $expected, received $($proc.ExitCode)" }
}
Test-LauncherExit 0
# Change only a throwaway copy of the launcher and its first manifest entry.
$temp = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
[void](New-Item -ItemType Directory -Path $temp)
Copy-Item -LiteralPath $exe -Destination $temp
$exe = Join-Path $temp 'DeClaude.exe'
try {
    Set-Content -LiteralPath "$temp\DeClaude.ps1" -Value '# modified'
    $proc = Start-Process -FilePath $exe -ArgumentList '--smoke-test' -PassThru -WindowStyle Hidden -RedirectStandardError "$temp\failure.txt" -Wait
    if ($proc.ExitCode -ne 1 -or !(Select-String -LiteralPath "$temp\failure.txt" -SimpleMatch 'A packaged file has changed: DeClaude.ps1')) {
        throw 'Modified file was not rejected as expected'
    }
} finally {
    Remove-Item -LiteralPath "$temp\DeClaude.ps1","$temp\failure.txt",$exe -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $temp
}
Write-Output 'Launcher metadata, desktop preview and modified file checks passed.'
