[CmdletBinding()]
param(
    [string[]]$ScanRoot = @(),
    [string[]]$DesktopData = @(),
    [string[]]$CodeConfig = @(),
    [string[]]$ProtectProject = @(),
    [switch]$Full,
    [switch]$RepairCoworkService,
    [switch]$Browser,
    [switch]$RemoveLocalStorage,
    [switch]$StopClaude,
    [switch]$Apply,
    [switch]$Yes
)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$arguments = @((Join-Path $PSScriptRoot 'declaude.cjs'))
foreach ($path in $ScanRoot) { $arguments += @('--scan', (Resolve-Path -LiteralPath $path).ProviderPath) }
foreach ($path in $DesktopData) { $arguments += @('--desktop', (Resolve-Path -LiteralPath $path).ProviderPath) }
foreach ($path in $CodeConfig) { $arguments += @('--config', (Resolve-Path -LiteralPath $path).ProviderPath) }
foreach ($path in $ProtectProject) { $arguments += @('--protect', (Resolve-Path -LiteralPath $path).ProviderPath) }
if ($RepairCoworkService) { $arguments += '--repair' }
if ($Browser) { $arguments += '--browser' }
if ($Full) { $arguments += '--full' }
if ($RemoveLocalStorage) { $arguments += '--database' }
if ($StopClaude) { $arguments += '--stopClaude' }
if ($Apply) { $arguments += '--apply' }
if ($Yes) { $arguments += '--yes' }
& $node @arguments
if ($LASTEXITCODE) { throw "DeClaude returned $LASTEXITCODE. See the messages above." }
