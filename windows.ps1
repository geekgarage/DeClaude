param([ValidateSet('inventory','identify','remove','locks','stop','residue','cleanResidue','repairCheck','repairApply')][string]$Mode = 'inventory')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
if($Mode -in 'repairCheck','repairApply'){
    . "$PSScriptRoot\cowork.ps1"
    if($Mode -eq 'repairCheck'){
        try{
            $plan=Get-CoworkRepair
            [pscustomobject]@{package=$plan.package;count=@($plan.keys | Where-Object {$_}).Count} | ConvertTo-Json -Compress
        }catch{[pscustomobject]@{warning=$_.Exception.Message} | ConvertTo-Json -Compress}
    }else{
        $package=[Console]::In.ReadToEnd()
        Invoke-CoworkRepair $package | ConvertTo-Json -Compress
    }
    exit
}
if ($Mode -in 'residue','cleanResidue') {
    . "$PSScriptRoot\leftovers.ps1"
    $request=[Console]::In.ReadToEnd() | ConvertFrom-Json
    if($Mode -eq 'residue'){
        Get-ClaudeResidue $request.full $request.browser | ConvertTo-Json -Compress -Depth 5
    }else{Remove-ClaudeResidue $request}
    exit
}
. "$PSScriptRoot\locks.ps1"
if ($Mode -eq 'stop') {
    $items = @([Console]::In.ReadToEnd() | ConvertFrom-Json)
    foreach($item in $items){Stop-ReviewedClaude $item}
    exit
}
if ($Mode -eq 'locks') {
    $files = @([Console]::In.ReadToEnd() | ConvertFrom-Json)
    $found = foreach($lock in Find-LockedFiles $files){
        $proc=if($lock.processId){ Get-Process -Id $lock.processId -ErrorAction SilentlyContinue }
        $info=if($proc){ Get-ClaudeProcessInfo $proc }else{ [pscustomobject]@{id=$lock.processId;name='Unknown';path='';allowed=$false} }
        [pscustomobject]@{file=$lock.file;owner=$info}
    }
    ConvertTo-Json -InputObject @($found) -Compress -Depth 4
    exit
}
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
$details = @($running | ForEach-Object { Get-ClaudeProcessInfo $_ })
$paths += @($details | Where-Object allowed | ForEach-Object { Split-Path -LiteralPath $_.path })
$activeCli = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
    $_.CommandLine -match '[\\/]@anthropic-ai[\\/]claude-code[\\/](cli|bin)[\\/.]'
})
[pscustomobject]@{
    roots=@($paths | Sort-Object -Unique)
    registered=$entries
    packages=@($packages | Select-Object PackageFullName,InstallLocation)
    processes=$details
    running=($running.Count + $activeCli.Count)
} | ConvertTo-Json -Compress -Depth 4
