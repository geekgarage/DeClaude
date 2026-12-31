param([ValidateSet('inventory','identify','remove')][string]$Mode = 'inventory')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
if ($Mode -eq 'identify') {
    $items = @([Console]::In.ReadToEnd() | ConvertFrom-Json)
    $found = foreach ($file in $items) {
        $info = [Diagnostics.FileVersionInfo]::GetVersionInfo($file)
        if ($info.ProductName -eq 'Claude Code') {
            [pscustomobject]@{path=$file; kind='code'}
        } elseif ($info.ProductName -in 'Claude','Claude Desktop' -and $info.CompanyName -match 'Anthropic') {
            [pscustomobject]@{path=$file; kind='desktop'}
        }
    }
    ConvertTo-Json -InputObject @($found) -Compress
    exit
}
$packages = @(Get-AppxPackage | Where-Object PackageFamilyName -eq 'Claude_pzs8sxrjxfjjc')
if ($Mode -eq 'remove') {
    $full = [Console]::In.ReadToEnd()
    $match = @($packages | Where-Object PackageFullName -eq $full)
    if ($match.Count -ne 1) { throw 'Package changed. Scan again.' }
    Remove-AppxPackage -Package $match[0].PackageFullName
    if (Get-AppxPackage | Where-Object PackageFullName -eq $full) { throw 'Package still installed.' }
    exit
}
$paths = @()
$entries = @()
foreach ($base in 'HKCU:\Software','HKLM:\Software','HKLM:\Software\WOW6432Node') {
    $key = "$base\Microsoft\Windows\CurrentVersion\Uninstall"
    if (Test-Path -LiteralPath $key) {
        foreach ($entry in Get-ChildItem -LiteralPath $key -ErrorAction SilentlyContinue) {
            $app = Get-ItemProperty -LiteralPath $entry.PSPath -ErrorAction SilentlyContinue
            if ($app.DisplayName -in 'Claude','Claude Desktop','Claude Code' -and $app.Publisher -match 'Anthropic') {
                $entries += $app.DisplayName
                if ($app.InstallLocation) { $paths += $app.InstallLocation.Trim('"') }
                foreach ($s in $app.DisplayIcon,$app.UninstallString) {
                    if ($s -match '^"?([A-Za-z]:\\[^"]+?\.exe)') { $paths += [IO.Path]::GetDirectoryName($Matches[1]) }
                }
            }
        }
    }
    $key = "$base\Microsoft\Windows\CurrentVersion\App Paths\claude.exe"
    if (Test-Path -LiteralPath $key) {
        $file = (Get-Item -LiteralPath $key).GetValue('')
        if ($file) { $paths += [IO.Path]::GetDirectoryName($file.Trim('"')) }
    }
}
$running = @(Get-Process -Name claude,claude-code,claude-desktop -ErrorAction SilentlyContinue)
$paths += @($running | Where-Object Path | ForEach-Object { Split-Path -LiteralPath $_.Path })
$activeCli = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
    $_.CommandLine -match '[\\/]@anthropic-ai[\\/]claude-code[\\/](cli|bin)[\\/.]'
})
[pscustomobject]@{
    roots=@($paths | Sort-Object -Unique)
    registered=$entries
    packages=@($packages | Select-Object PackageFullName,InstallLocation)
    running=($running.Count + $activeCli.Count)
} | ConvertTo-Json -Compress -Depth 4
