# Separate, opt-in repair for orphaned Claude MSIX registrations only.
$script:CoworkKey='SYSTEM\CurrentControlSet\Services\CoworkVMService'
$script:CoworkEvent='SYSTEM\CurrentControlSet\Services\EventLog\Application\CoworkVMService'
function Test-CoworkIdentity($Service,$Entry) {
    $package=[string]$Entry.PackageFullName
    if($package -notmatch '^Claude_\d+\.\d+\.\d+\.\d+_(x64|arm64)__pzs8sxrjxfjjc$'){return $false}
    $exe=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) "WindowsApps\$package\app\resources\cowork-svc.exe"
    return ($Service.Name -eq 'CoworkVMService' -and $Service.DisplayName -eq 'Claude' -and
        $Service.State -eq 'Stopped' -and $Service.StartMode -eq 'Disabled' -and $Service.ProcessId -eq 0 -and
        ([string]$Service.PathName).Trim('"') -eq $exe -and ([string]$Entry.ImagePath).Trim('"') -eq $exe -and
        $Entry.Start -eq 4 -and $Entry.Type -eq 528 -and $Entry.DisplayName -eq 'Claude' -and
        $Entry.AppUserModelId -eq 'Claude_pzs8sxrjxfjjc!Claude')
}
function Assert-CoworkAbsent {
    if(Get-AppxPackage -AllUsers -ErrorAction Stop | Where-Object PackageFamilyName -eq 'Claude_pzs8sxrjxfjjc'){
        throw 'Claude is registered on this PC. Uninstall it before using repair.'
    }
    if(Get-AppxProvisionedPackage -Online -ErrorAction Stop | Where-Object PackageName -like 'Claude_*_pzs8sxrjxfjjc'){
        throw 'Claude is provisioned on this PC. Repair skipped.'
    }
    $apps=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'WindowsApps'
    if(Get-ChildItem -LiteralPath $apps -Filter 'Claude_*_pzs8sxrjxfjjc' -Directory -Force -ErrorAction Stop){
        throw 'Claude package files remain in WindowsApps. Repair skipped.'
    }
}
function Get-CoworkRepair {
    $svc=Get-CimInstance Win32_Service -Filter "Name='CoworkVMService'" -ErrorAction Stop
    if(!(Test-Path -LiteralPath "HKLM:\$script:CoworkKey" -ErrorAction Stop)){
        if($svc){throw 'Service registration is absent but Windows still lists CoworkVMService. Restart Windows and rescan.'}
        if(Test-Path -LiteralPath "HKLM:\$script:CoworkEvent"){throw 'Only an event source remains. No matching service to verify. Preserved.'}
        return
    }
    $entry=Get-ItemProperty -LiteralPath "HKLM:\$script:CoworkKey" -ErrorAction Stop
    if(!$svc -or !(Test-CoworkIdentity $svc $entry)){throw 'Service state or Claude package identity does not match. Preserved.'}
    if(!([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
        throw 'Run DeClaude as administrator to check the orphaned Cowork service.'
    }
    Assert-CoworkAbsent
    if((Get-Service -Name CoworkVMService -ErrorAction Stop).DependentServices.Count -ne 0){throw 'Another service depends on CoworkVMService.'}
    if(Test-Path -LiteralPath $entry.ImagePath.Trim('"') -ErrorAction Stop){throw 'Service executable still present. Repair skipped.'}
    $keys=@($script:CoworkKey)
    if(Test-Path -LiteralPath "HKLM:\$script:CoworkEvent"){
        $eventKey=Get-Item -LiteralPath "HKLM:\$script:CoworkEvent" -ErrorAction Stop
        if($eventKey.SubKeyCount -or $eventKey.GetValue('EventMessageFile') -ne "$env:SystemRoot\System32\EventCreate.exe" -or
            @($eventKey.GetValueNames()|Where-Object {$_ -notin 'CustomSource','EventMessageFile','TypesSupported'}).Count){
            throw 'Unrecognized Cowork event source. Repair skipped.'
        }
        $keys+=$script:CoworkEvent
    }
    $children=@(Get-ChildItem -LiteralPath "HKLM:\$script:CoworkKey" -Recurse -ErrorAction Stop)
    foreach($child in $children){
        $relative=$child.Name.Substring(('HKEY_LOCAL_MACHINE\'+$script:CoworkKey+'\').Length)
        if($relative -notin 'Security','TriggerInfo','TriggerInfo\0'){throw 'Unexpected service subkey. Repair skipped.'}
    }
    foreach($k in @($keys)+@($children|ForEach-Object {$_.Name.Substring('HKEY_LOCAL_MACHINE\'.Length)})){
        $h=[Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($k,[Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree,[System.Security.AccessControl.RegistryRights]::Delete)
        if(!$h){throw 'Registry changed. Scan again.'}
        $h.Close()
    }
    [pscustomobject]@{package=$entry.PackageFullName;keys=$keys;children=@($children.Name)}
}
function Export-CoworkKey([string]$Key,[string]$Path,[string[]]$Children){
    if($Key -notin $script:CoworkKey,$script:CoworkEvent){throw 'Unexpected export target.'}
    $null=& "$env:SystemRoot\System32\reg.exe" export "HKLM\$Key" $Path
    if($LASTEXITCODE -ne 0){throw 'Could not back up Cowork registration.'}
    $lines=Get-Content -LiteralPath $Path -Encoding Unicode -ErrorAction Stop
    if($lines[0] -ne 'Windows Registry Editor Version 5.00' -or $lines -notcontains "[HKEY_LOCAL_MACHINE\$Key]"){throw 'Invalid registry backup.'}
    if($Key -eq $script:CoworkKey){
        foreach($child in $Children){if($lines -notcontains "[$child]"){throw 'Incomplete registry backup.'}}
        if(!($lines -match '^"PackageFullName"="Claude_')){throw 'Missing package metadata in backup.'}
    }elseif(!($lines -match '^"EventMessageFile"=')){throw 'Missing event metadata in backup.'}
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256 -ErrorAction Stop).Hash
}
function Remove-CoworkRegistration([string]$Key){
    if($Key -notin $script:CoworkKey,$script:CoworkEvent){throw 'Unexpected removal target.'}
    [Microsoft.Win32.Registry]::LocalMachine.DeleteSubKeyTree($Key,$true)
    if(Test-Path -LiteralPath "HKLM:\$Key" -ErrorAction Stop){throw 'Cowork registration still present.'}
}
function Get-CoworkBackupRoot { [Environment]::GetFolderPath('LocalApplicationData') }
function Invoke-CoworkRepair([string]$Package){
    $plan=Get-CoworkRepair
    if(!$plan -or $plan.package -ne $Package){throw 'Service changed since preview. Scan again.'}
    $dir=Join-Path (Get-CoworkBackupRoot) ('DeClaude-preserved-Cowork-'+[guid]::NewGuid())
    $null=New-Item -Path $dir -ItemType Directory -ErrorAction Stop
    try{
        $hashes=@{}
        $i=0
        foreach($key in $plan.keys){
            $i++
            $hashes[$key]=Export-CoworkKey $key "$dir\$i.reg" $plan.children
        }
        $now=Get-CoworkRepair
        if(!$now -or $now.package -ne $plan.package -or ($now.keys -join '|') -ne ($plan.keys -join '|')){throw 'Registration changed during backup.'}
        $i=0
        foreach($key in $now.keys){
            $i++
            $copy="$dir\check-$i.reg"
            if((Export-CoworkKey $key $copy $now.children) -ne $hashes[$key]){throw 'Registry changed during backup.'}
            Remove-Item -LiteralPath $copy -ErrorAction Stop
        }
        foreach($key in $plan.keys){Remove-CoworkRegistration $key}
        [pscustomobject]@{backup=$dir;restart=$true}
    }catch{throw "Repair incomplete. Check backups at $dir. $($_.Exception.Message)"}
}
