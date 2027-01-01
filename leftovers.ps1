# Windows cleanup uses fixed targets. The UI never supplies a registry path or command.
function Test-ClaudePackageBinary([string]$Path,[switch]$ServiceOnly) {
    $root=[regex]::Escape([Environment]::GetFolderPath('ProgramFiles')+'\WindowsApps\Claude_')
    $leaf=if($ServiceOnly){'resources\\cowork-svc'}else{'(?:Claude|resources\\cowork-svc)'}
    return $Path -match ('^'+$root+'\d+\.\d+\.\d+\.\d+_(x64|arm64)__pzs8sxrjxfjjc\\app\\'+$leaf+'\.exe$')
}
function Get-ClaudeRuleProgram([string]$Rule) {
    $fields=$Rule.Split('|')
    $app=@($fields -like 'App=*')
    if($app.Count -eq 1 -and $fields -contains 'Name=Claude' -and $fields -contains 'Dir=Out' -and $fields -contains 'Action=Allow'){
        $path=$app[0].Substring(4)
        if(Test-ClaudePackageBinary $path){return $path}
    }
}
function Get-ClaudeRegistryTargets([bool]$Full,[bool]$Browser){
    if($Full){
        $base='Software\Microsoft\Windows\CurrentVersion'
        "$base\Notifications\Settings\Claude_pzs8sxrjxfjjc!Claude"
        "$base\BackgroundAccessApplications\Claude_pzs8sxrjxfjjc"
    }
    if($Browser){
        foreach($app in 'Google\Chrome','Microsoft\Edge','Island\Island','Palo Alto Networks\PrismaAccessBrowser'){
            "Software\$app\NativeMessagingHosts\com.anthropic.claude_browser_extension"
        }
    }
}
function Get-ClaudeResidue([bool]$Full,[bool]$Browser){
    $admin=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    $warnings=@()
    $items=@()
    foreach($sub in Get-ClaudeRegistryTargets $Full $Browser){
        $key=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($sub)
        if(!$key){continue}
        try{
            if($key.SubKeyCount){$warnings+="Preserved nested registry key HKCU\$sub";continue}
            $kind='Claude registration'
            $value=''
            if($sub -like '*\NativeMessagingHosts\*'){
                $kind='Browser bridge'
                $value=$key.GetValue('','')
                $expected=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude-NativeHost\com.anthropic.claude_browser_extension.json'
                if(@($key.GetValueNames()|Where-Object {$_ -ne ''}).Count -or ($value -and $value -ne $expected)){
                    $warnings+="Preserved unfamiliar browser bridge HKCU\$sub";continue
                }
            }
            $items+=[pscustomobject]@{kind=$kind;p="HKCU\$sub";id=$sub;target=$value}
        }finally{$key.Close()}
    }
    if($Full){
        $svc=Get-CimInstance Win32_Service -Filter "Name='CoworkVMService'"
        if($svc){
            $bin=([string]$svc.PathName).Trim('"')
            $reg='HKLM:\SYSTEM\CurrentControlSet\Services\CoworkVMService'
            if(!(Test-Path -LiteralPath $reg)){
                $warnings+='CoworkVMService is still cached. Restart Windows, then rescan.'
            }elseif($svc.DisplayName -eq 'Claude' -and $svc.State -eq 'Stopped' -and $svc.StartMode -eq 'Disabled' -and (Test-ClaudePackageBinary $bin -ServiceOnly)){
                if((Get-ItemProperty -LiteralPath $reg).Type -eq 528){
                    $warnings+='Windows manages this packaged service. After uninstalling Claude, run Repair Cowork service as administrator to check for an orphan.'
                }else{
                    $items+=[pscustomobject]@{kind='Disabled service (admin)';id='CoworkVMService';p="CoworkVMService - $bin";target=$bin}
                }
            }else{$warnings+='CoworkVMService is active or unrecognized. Service preserved.'}
        }
        try{
            $rules=Get-Item -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Services\SharedAccess\Parameters\FirewallPolicy\FirewallRules'
            foreach($id in $rules.GetValueNames()){
                if($id -notmatch '^\{[a-f0-9-]{36}\}$'){continue}
                $bin=Get-ClaudeRuleProgram $rules.GetValue($id)
                if($bin){$items+=[pscustomobject]@{kind='Outbound rule (admin)';id=$id;p="$bin - $id";target=$bin}}
            }
        }catch{$warnings+='Could not inspect local firewall rules.'}
        if(!$admin -and @($items|Where-Object {$_.kind -like '*(admin)'}).Count){
            $warnings+='Run DeClaude as administrator under the same account to remove the listed service and firewall rules.'
        }
    }
    [pscustomobject]@{items=$items;warnings=$warnings;admin=$admin}
}
function Remove-DisabledClaudeService {
    $result=& "$env:SystemRoot\System32\sc.exe" delete CoworkVMService
    if($LASTEXITCODE -ne 0){throw "Service removal failed: $result"}
}
function Remove-ClaudeResidue($Request){
    $browser=$Request.kind -eq 'Browser bridge'
    $scan=Get-ClaudeResidue (!$browser) $browser
    $matchesNow=@($scan.items | Where-Object {$_.kind -eq $Request.kind -and $_.id -eq $Request.id -and $_.target -eq $Request.target})
    if($matchesNow.Count -ne 1){throw 'Windows item changed. Scan again.'}
    $item=$matchesNow[0]
    if($item.kind -like '*(admin)' -and !$scan.admin){throw 'Administrator access required.'}
    if($item.kind -like '*(admin)'){
        # A registered app on another Windows account can still use this machine-wide entry.
        if(Get-AppxPackage -AllUsers -ErrorAction Stop | Where-Object PackageFamilyName -eq 'Claude_pzs8sxrjxfjjc'){
            throw 'Claude is still registered on this PC. Remove the app first and rescan.'
        }
    }
    switch($item.kind){
        'Disabled service (admin)' {
            Remove-DisabledClaudeService
        }
        'Outbound rule (admin)' {
            $rule=@(Get-NetFirewallRule -PolicyStore PersistentStore -Name $item.id)
            if($rule.Count -ne 1 -or $rule[0].DisplayName -ne 'Claude' -or $rule[0].Direction -ne 'Outbound' -or $rule[0].Action -ne 'Allow'){throw 'Rule changed.'}
            $filter=$rule[0] | Get-NetFirewallApplicationFilter
            if($filter.Program -ne $item.target){throw 'Rule program changed.'}
            $rule[0] | Remove-NetFirewallRule -Confirm:$false
        }
        default {
            [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKey($item.id,$true)
        }
    }
    if(@((Get-ClaudeResidue (!$browser) $browser).items | Where-Object {$_.id -eq $item.id}).Count){throw 'Removal pending or incomplete. Scan again.'}
}
