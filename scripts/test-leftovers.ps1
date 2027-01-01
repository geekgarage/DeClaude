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
