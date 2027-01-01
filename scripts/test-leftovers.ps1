$ErrorActionPreference='Stop'
. "$PSScriptRoot\..\leftovers.ps1"
$root=[Environment]::GetFolderPath('ProgramFiles')+'\WindowsApps\Claude_19.1.0.0_x64__pzs8sxrjxfjjc\app'
$bin="$root\Claude.exe"
$svc="$root\resources\cowork-svc.exe"
if(!(Test-ClaudePackageBinary $svc -ServiceOnly) -or (Test-ClaudePackageBinary $bin -ServiceOnly)){throw 'Service filter failed'}
foreach($other in 'C:\project\Claude.exe',"$bin.bak","$root\another.exe",($bin.Replace('pzs8sxrjxfjjc','other'))){
    if(Test-ClaudePackageBinary $other){throw 'Other app matched'}
}
$sample="v2.30|Action=Allow|Dir=Out|App=$bin|Name=Claude|"
if((Get-ClaudeRuleProgram $sample) -ne $bin){throw 'Missed rule'}
if((Get-ClaudeRuleProgram ($sample+'App=other|')) -or (Get-ClaudeRuleProgram $sample.Replace('Out','In'))){throw 'Unrelated rule matched'}
if(@(Get-ClaudeRegistryTargets $false $false).Count -or @(Get-ClaudeRegistryTargets $false $true).Count -ne 4){throw 'Optional scope error'}

# Simulate all system operations. No real service, rule or registry key is changed.
$script:item=[pscustomobject]@{kind='Outbound rule (admin)';id='fixture';target=$bin}
$script:admin=$true
$script:program=$bin
$script:installed=$false
$script:deleted=0
function Get-ClaudeResidue { [pscustomobject]@{items=@($script:item);admin=$script:admin} }
function Get-AppxPackage {param([switch]$AllUsers) if($script:installed){[pscustomobject]@{PackageFamilyName='Claude_pzs8sxrjxfjjc'}} }
function Get-NetFirewallRule { [pscustomobject]@{DisplayName='Claude';Direction='Outbound';Action='Allow'} }
function Get-NetFirewallApplicationFilter { [pscustomobject]@{Program=$script:program} }
function Remove-NetFirewallRule { $script:deleted++;$script:item=$null }
function Expect-Blocked($request){
    try{Remove-ClaudeResidue $request}catch{return}
    throw 'Unexpected removal'
}
$req=$script:item
$script:admin=$false
Expect-Blocked $req
$script:admin=$true
$script:installed=$true
Expect-Blocked $req
$script:installed=$false
$script:program='C:\other\Claude.exe'
Expect-Blocked $req
$script:program=$bin
Expect-Blocked ([pscustomobject]@{kind=$req.kind;target=$bin;id='different'})
if($script:deleted){throw 'Unexpected delete'}
Remove-ClaudeResidue $req
if($script:deleted -ne 1){throw 'Deletion failed'}
function Remove-DisabledClaudeService { $script:deleted++;$script:item=$null }
$script:item=[pscustomobject]@{kind='Disabled service (admin)';id='CoworkVMService';target=$svc}
$req=$script:item
$script:admin=$false
Expect-Blocked $req
$script:admin=$true
Remove-ClaudeResidue $req
if($script:deleted -ne 2){throw 'Service removal failed'}
'Windows residue checks passed'

# Test the orphan repair offline. Override every registry writer and all package reads.
. "$PSScriptRoot\..\cowork.ps1"
$identity=[pscustomobject]@{Name='CoworkVMService';DisplayName='Claude';State='Stopped';StartMode='Disabled';ProcessId=0;PathName=$svc}
$entry=[pscustomobject]@{ImagePath=$svc;Start=4;Type=528;DisplayName='Claude';PackageFullName='Claude_19.1.0.0_x64__pzs8sxrjxfjjc';AppUserModelId='Claude_pzs8sxrjxfjjc!Claude'}
if(!(Test-CoworkIdentity $identity $entry)){throw 'Missing service match'}
$identity.State='Running'
if(Test-CoworkIdentity $identity $entry){throw 'Running service matched'}
$identity.State='Stopped'
$entry.PackageFullName='Claude_18.1.0.0_x64__pzs8sxrjxfjjc'
if(Test-CoworkIdentity $identity $entry){throw 'Package mismatch accepted'}
$script:fixtureRoot=Join-Path ([IO.Path]::GetTempPath()) ('cowork-test-'+[guid]::NewGuid())
$null=New-Item -ItemType Directory -Path $script:fixtureRoot
function Get-CoworkBackupRoot { $script:fixtureRoot }
function Get-CoworkRepair {
    $script:checks++
    $pkg=if($script:scenario -eq 'changed' -and $script:checks -gt 1){'new'}else{'fixture'}
    [pscustomobject]@{package=$pkg;keys=@('service','event');children=@()}
}
function Export-CoworkKey($Key,$Path,$Children){
    if($script:scenario -eq 'error' -and $Key -eq 'event'){throw 'backup error'}
    Set-Content -LiteralPath $Path -Value 'fixture'
    if($script:scenario -eq 'hash' -and $Path -match 'check-'){return 'bad'}
    return 'hash'
}
function Remove-CoworkRegistration($Key){$script:removed+=$Key}
try{
    foreach($scenario in 'error','changed','hash','success'){
        $script:checks=0
        $script:removed=@()
        $failed=$false
        try{$result=Invoke-CoworkRepair 'fixture'}catch{$failed=$true}
        if($scenario -eq 'success'){
            if($failed -or !$result.restart -or ($script:removed -join ',') -ne 'service,event'){throw 'Expected repair and restart'}
        }elseif(!$failed -or $script:removed.Count){throw "Unsafe repair: $scenario"}
    }
}finally{
    $resolved=(Resolve-Path -LiteralPath $script:fixtureRoot).Path
    if($resolved -eq $script:fixtureRoot -and (Split-Path $resolved -Leaf) -like 'cowork-test-*'){Remove-Item -LiteralPath $resolved -Force -Recurse}
}
'Cowork repair safeguards passed'
# Use an isolated HKCU fixture, never the real Classes key or a registered protocol.
$fixtureId='Software\DeClaude-test-'+[guid]::NewGuid()
$fixtureHive=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($fixtureId)
$fixtureHome=Join-Path ([IO.Path]::GetTempPath()) ('declaude-test-'+[guid]::NewGuid())
$fakeExe=Join-Path $fixtureHome '.local\bin\claude.exe'
$fakeCommand='"'+$fakeExe+'" --handle-uri "%1"'
$sub='Software\Classes\claude-cli'
function Assert-HandlerPreserved {
    $rejected=$false
    try{Remove-StaleClaudeHandler $handler $fixtureHive $fixtureHome}catch{$rejected=$true}
    if(!$rejected -or !$fixtureHive.OpenSubKey("$sub\shell\open\command")){throw 'Changed handler was removed'}
}
try{
    if(Get-StaleClaudeHandler $fixtureHive $fixtureHome){throw 'Missing registration matched'}
    $key=$fixtureHive.CreateSubKey($sub)
    $key.SetValue('','URL:Claude Code URL Handler')
    $key.SetValue('URL Protocol','')
    $key.Close()
    $commandKey=$fixtureHive.CreateSubKey("$sub\shell\open\command")
    $commandKey.SetValue('',$fakeCommand)
    $commandKey.Close()
    $handler=Get-StaleClaudeHandler $fixtureHive $fixtureHome
    if(!$handler -or $handler.target -cne $fakeCommand){throw 'Missing stale handler'}
    $null=New-Item -ItemType Directory -Path (Split-Path $fakeExe)
    Set-Content -LiteralPath $fakeExe -Value 'fixture'
    if(Get-StaleClaudeHandler $fixtureHive $fixtureHome){throw 'Live handler matched'}
    Assert-HandlerPreserved
    Remove-Item -LiteralPath $fakeExe
    $key=$fixtureHive.CreateSubKey("$sub\shell\open\command")
    $key.SetValue('',$fakeCommand+' --extra')
    $key.Close()
    Assert-HandlerPreserved
    $key=$fixtureHive.CreateSubKey("$sub\shell\open\command")
    $key.SetValue('',$fakeCommand)
    $key.SetValue('other','keep')
    $key.Close()
    Assert-HandlerPreserved
    $key=$fixtureHive.CreateSubKey("$sub\shell\open\command")
    $key.DeleteValue('other')
    $key.Close()
    $fixtureHive.CreateSubKey("$sub\extra").Close()
    Assert-HandlerPreserved
    $fixtureHive.DeleteSubKey("$sub\extra")
    $fixtureHive.CreateSubKey('Software\Classes\claude').Close()
    Remove-StaleClaudeHandler $handler $fixtureHive $fixtureHome
    if((Get-StaleClaudeHandler $fixtureHive $fixtureHome) -or !$fixtureHive.OpenSubKey('Software\Classes\claude')){
        throw 'Unexpected protocol removal result'
    }
}finally{
    $fixtureHive.Close()
    if($fixtureId -match '^Software\\DeClaude-test-[a-f0-9-]{36}$'){
        [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($fixtureId)
    }
    foreach($d in @((Split-Path $fakeExe),(Join-Path $fixtureHome '.local'),$fixtureHome)){
        if(Test-Path -LiteralPath $d){[IO.Directory]::Delete($d,$false)}
    }
}
'Claude URL handler fixture passed'
