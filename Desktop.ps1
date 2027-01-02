param([switch]$SmokeTest)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName PresentationFramework, System.Windows.Forms
$script:worker=$null
$script:phase='idle'
$script:boxes=@()
$script:response=$null
function Show-Problem([string]$message) {
    [void][Windows.MessageBox]::Show($message,'DeClaude','OK','Warning')
}
try {
    $node=Join-Path $PSScriptRoot 'runtime\node.exe'
    if (!(Test-Path -LiteralPath $node)) { $node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source }
    if (!(Test-Path -LiteralPath "$PSScriptRoot\node_modules\classic-level")) { throw 'Dependencies are missing. Use the portable ZIP or follow the README setup instructions.' }
    $window=[Windows.Markup.XamlReader]::Parse([IO.File]::ReadAllText("$PSScriptRoot\Desktop.xaml"))
    $ui=@{}
    foreach ($name in 'CursorCheck','Full','Database','Browser','Helper','Repair','Scan','AddFolder','RemoveFolder','Folders','FolderType','Heading','Status','Intro','Review','Progress','Toggle','Report','Count','Results','Warnings','Indicators','Clean','Note','Privacy','ExitRepair','RepairHint') {
        $ui[$name]=$window.FindName($name)
        if (!$ui[$name]) { throw "Missing control $name" }
    }
} catch { if($SmokeTest){throw}; Show-Problem $_.Exception.Message; exit 1 }
$timer=New-Object Windows.Threading.DispatcherTimer
$timer.Interval=[TimeSpan]::FromMilliseconds(150)
function Stop-Preview {
    $timer.Stop()
    if($script:worker) {
        try { $script:worker.StandardInput.Close() } catch {}
        $script:worker.Dispose()
        $script:worker=$null
    }
}
function Set-Phase($value) {
    $script:phase=$value
    $ui.Privacy.IsEnabled=$false
    $busy=$value -in 'scanning','applying','unlocking'
    $ui.ExitRepair.IsEnabled=$ui.Repair.IsChecked -and !$busy
    $ui.ExitRepair.Visibility=$ui.RepairHint.Visibility=if($ui.Repair.IsChecked){'Visible'}else{'Collapsed'}
    $ui.Privacy.Visibility=$ui.CursorCheck.Visibility=if($ui.Repair.IsChecked){'Collapsed'}else{'Visible'}
    foreach($key in 'CursorCheck','Full','Database','Browser','Helper','Repair','Scan','AddFolder','RemoveFolder','FolderType','Folders','Toggle','Results') { $ui[$key].IsEnabled=!$busy }
    if($ui.Repair.IsChecked){
        foreach($key in 'CursorCheck','Full','Database','Browser','Helper','AddFolder','RemoveFolder','FolderType','Folders'){ $ui[$key].IsEnabled=$false }
    }
    $ui.Progress.IsIndeterminate=$busy
    $ui.Progress.Visibility=if($busy){'Visible'}else{'Hidden'}
    $ui.Clean.IsEnabled=$false
}
function Reset-View {
    Stop-Preview
    Set-Phase 'idle'
    $ui.Intro.Visibility='Visible'
    $ui.Review.Visibility=$ui.Report.Visibility=$ui.Warnings.Visibility='Collapsed'
    $ui.Results.Items.Clear()
    $script:boxes=@()
    $script:response=$null
    $ui.Heading.Text='Claude cleanup'
    $ui.Status.Text='Start with a read-only scan of this Windows account.'
    $ui.Indicators.Text='Checks for Umber Finch, Sift and Glistening Summit.'
    $ui.Note.Text='Nothing is removed until you confirm.'
    $ui.Scan.Content='Scan this PC'
    $ui.Clean.Content='Review removal'
    if($ui.Full.IsChecked){ $ui.Note.Text='Full cleanup removes Claude history, global settings, plugins and skill workspaces.' }
    if($ui.Repair.IsChecked){
        $ui.Heading.Text='Cowork service repair'
        $ui.Status.Text='Administrator scan for an orphaned Claude MSIX service only.'
        $ui.Note.Text='Registry backup required. Restart Windows manually after repair.'
        $ui.Scan.Content='Check service'
    }
}
function Update-Selection {
    $n=@($script:boxes | Where-Object IsChecked).Count
    $ui.Count.Text="$n of $($script:boxes.Count) actions selected"
    $ui.Toggle.Content=if($n){'Clear selection'}else{'Select all'}
    $ui.Clean.IsEnabled=($script:phase -eq 'ready' -and (($n -gt 0 -and !$script:response.running) -or $script:response.blockers.Count -gt 0))
}
function Set-PrivacyReport($lines) {
    $script:privacyText=$lines -join [Environment]::NewLine
    $ui.Privacy.IsEnabled=[bool]$script:privacyText
}
$ui.Privacy.Add_Click({
    $dialog=New-Object Windows.Window
    $dialog.Owner=$window
    $dialog.Title='Local privacy report'
    $dialog.Width=610
    $dialog.Height=480
    $dialog.WindowStartupLocation='CenterOwner'
    $panel=New-Object Windows.Controls.DockPanel
    $panel.Margin=18
    $save=New-Object Windows.Controls.Button
    $save.Content='Save anonymous text report'
    $save.Padding='12,7'
    [Windows.Controls.DockPanel]::SetDock($save,'Bottom')
    [void]$panel.Children.Add($save)
    $text=New-Object Windows.Controls.TextBox
    $text.IsReadOnly=$true
    $text.TextWrapping='Wrap'
    $text.VerticalScrollBarVisibility='Auto'
    $text.Text=$script:privacyText
    [void]$panel.Children.Add($text)
    $dialog.Content=$panel
    $save.Add_Click({
        $picker=New-Object Microsoft.Win32.SaveFileDialog
        $picker.Filter='Text report (*.txt)|*.txt'
        $picker.FileName='DeClaude-privacy.txt'
        $picker.OverwritePrompt=$false
        if($picker.ShowDialog() -eq $true){
            try{
                if($picker.FileName.StartsWith('\\') -or [IO.Path]::GetExtension($picker.FileName) -ine '.txt' -or $picker.FileName.Substring(2).Contains(':')){throw 'Choose a local text file.'}
                $parent=[IO.Directory]::GetParent($picker.FileName)
                while($parent){
                    if($parent.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Choose a local folder.'}
                    $parent=$parent.Parent
                }
                $stream=[IO.File]::Open($picker.FileName,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
                try{
                    $bytes=[Text.Encoding]::UTF8.GetBytes($script:privacyText)
                    $stream.Write($bytes,0,$bytes.Length)
                }finally{$stream.Dispose()}
                $save.Content='Saved'
            }catch{Show-Problem 'Could not save. Choose a new filename in a writable folder.'}
        }
    })
    [void]$dialog.ShowDialog()
})
function Show-Preview($data) {
    $ui.Results.Items.Clear()
    $ui.Warnings.Visibility='Collapsed'
    $ui.Clean.Content='Review removal'
    $script:response=$data
    Set-Phase 'ready'
    Set-PrivacyReport $data.privacy
    $ui.Scan.Content='Scan again'
    $ui.Intro.Visibility='Collapsed'
    $ui.Review.Visibility='Visible'
    $ui.Heading.Text='Review scan results'
    $ui.Status.Text='Uncheck anything you want to keep. No changes made.'
    $ui.Note.Text='Removal is permanent. Settings and saved sign-ins may be cleared.'
    if($ui.Full.IsChecked){ $ui.Note.Text='Full cleanup removes global history, plugins, skills and sessions. Save your work first.' }
    if($data.running) { $ui.Note.Text='Close Claude Desktop and Claude Code, then scan again.' }
    if(!$data.items.Count) {
        $ui.Review.Visibility='Collapsed'
        $ui.Report.Visibility='Visible'
        $ui.Note.Text='No files were changed.'
        if($data.warnings.Count){
            $ui.Heading.Text='Scan needs review'
            $ui.Status.Text='No confirmed removal actions. Check the warnings below.'
            $ui.Report.Text=$data.warnings -join ([Environment]::NewLine*2)
        }else{
            $ui.Heading.Text='Nothing to remove'
            $ui.Status.Text='Scan complete. No eligible cleanup actions found.'
            $ui.Report.Text='No matching cleanup items were found in the scanned locations. DeClaude keeps shared storage when it contains no matching tracking keys. Your project files and history stay in place.'
        }
    }
    if($data.blockers.Count){
        $ui.Clean.Content='Close Claude and rescan'
        $ui.Note.Text='Save your work. Review running processes before closing them.'
        $ui.Heading.Text='Claude is running'
        $ui.Status.Text='Review the process list and rescan before selecting files.'
    }
    $ui.Indicators.Text=if($data.hits.Count){'Indicators: '+($data.hits -join ', ')+'. A match does not prove execution.'}else{'No readable tracking markers found in the inspected data.'}
    if($ui.Repair.IsChecked){
        $ui.Indicators.Text='Only CoworkVMService is in scope. No project or browser cleanup.'
        if($data.items.Count){
            $ui.Note.Text='The repair exports the registry entries before removal. Restart Windows afterward.'
        }elseif(!$data.warnings.Count){
            $ui.Report.Text='No CoworkVMService registration or running service was found.'
        }
    }
    if($data.warnings.Count){
        $ui.Warnings.Content="View warnings ($($data.warnings.Count))"
        $ui.Warnings.Visibility='Visible'
    }
    if($data.items.Count){ $ui.Report.Visibility='Collapsed' }
    $script:boxes=@(foreach($row in $data.items) {
        $box=New-Object Windows.Controls.CheckBox
        $box.Tag=$row.id
        $box.Margin='4,6,6,6'
        $box.HorizontalContentAlignment='Stretch'
        $box.VerticalContentAlignment='Top'
        $box.IsChecked=$true
        $panel=New-Object Windows.Controls.StackPanel
        $panel.Margin='7,0,0,0'
        $title=New-Object Windows.Controls.TextBlock
        $title.Text="$($row.category)   /   $($row.detail)"
        $title.FontWeight='SemiBold'
        $title.Foreground='#175E59'
        $title.TextWrapping='Wrap'
        $pathText=New-Object Windows.Controls.TextBlock
        $pathText.Text=$row.p
        $pathText.TextWrapping='Wrap'
        $pathText.FontSize=13
        $pathText.Foreground='#425969'
        $pathText.Margin='0,3,0,0'
        [void]$panel.Children.Add($title)
        [void]$panel.Children.Add($pathText)
        $box.Content=$panel
        $box.Add_Click({Update-Selection})
        [void]$ui.Results.Items.Add($box)
        $box
    })
    Update-Selection
}
function Show-Report($heading,$summary,$details) {
    Stop-Preview
    Set-Phase 'finished'
    $ui.Heading.Text=$heading
    $ui.Status.Text=$summary
    $ui.Intro.Visibility=$ui.Review.Visibility='Collapsed'
    $ui.Report.Visibility='Visible'
    $ui.Report.Text=$details -join [Environment]::NewLine
    $ui.Report.ScrollToHome()
    $ui.Scan.Content='Scan again'
    $ui.Note.Text='Run a fresh scan to check remaining items.'
    if($ui.Repair.IsChecked -and $details -match 'Registration removed'){
        $ui.Heading.Text='Restart required'
        $ui.Note.Text='Restart Windows when ready. Run Repair Cowork service again to verify.'
    }
}
function Send-Request($request) {
    $bytes=[Text.Encoding]::UTF8.GetBytes(($request | ConvertTo-Json -Compress -Depth 5))
    $script:worker.StandardInput.WriteLine([Convert]::ToBase64String($bytes))
    $script:pending=$script:worker.StandardOutput.ReadLineAsync()
    $timer.Start()
}
function Start-Preview {
    Reset-View
    Set-Phase 'scanning'
    $ui.Status.Text='Scanning local files and Windows registrations...'
    $info=New-Object Diagnostics.ProcessStartInfo
    $info.FileName=$node
    $info.WorkingDirectory=$PSScriptRoot
    $info.Arguments='desktop.cjs'
    $info.UseShellExecute=$false
    $info.CreateNoWindow=$true
    $info.RedirectStandardInput=$info.RedirectStandardOutput=$info.RedirectStandardError=$true
    $info.StandardOutputEncoding=$info.StandardErrorEncoding=[Text.Encoding]::UTF8
    $script:worker=New-Object Diagnostics.Process
    $script:worker.StartInfo=$info
    [void]$script:worker.Start()
    $script:errTask=$script:worker.StandardError.ReadToEndAsync()
    if($ui.Repair.IsChecked){
        Send-Request @{action='scan';folders=@();repair=$true}
        return
    }
    Send-Request @{action='scan';folders=@($ui.Folders.Items);cursor=[bool]$ui.CursorCheck.IsChecked;browser=[bool]$ui.Browser.IsChecked;full=[bool]$ui.Full.IsChecked;database=[bool]$ui.Database.IsChecked}
}
function Read-Response {
    if(!$script:pending.IsCompleted){return}
    $timer.Stop()
    $line=$script:pending.GetAwaiter().GetResult()
    if(!$line){ throw ('The scan engine stopped. '+$script:errTask.GetAwaiter().GetResult()) }
    $data=$line | ConvertFrom-Json
    if($data.state -eq 'ready'){ Show-Preview $data }
    elseif($data.state -eq 'done'){
        Show-Report 'Cleanup report' "Finished with $($data.errors) errors. Review the details below." $data.log
        Set-PrivacyReport $data.privacy
        if($ui.Privacy.IsEnabled){
            $ui.Indicators.Text='See Privacy report for verification results.'
            $ui.Note.Text='Review the rescan before taking further action.'
        }
    }else{throw 'Unexpected response from scan engine.'}
}
$timer.Add_Tick({try{Read-Response}catch{Show-Report 'Unable to finish' 'Review the message below.' $_.Exception.Message}})
$ui.Scan.Add_Click({try{Start-Preview}catch{Show-Report 'Scan unavailable' 'Review the message below.' $_.Exception.Message}})
$ui.Toggle.Add_Click({
    $value=$ui.Toggle.Content -eq 'Select all'
    foreach($box in $script:boxes){$box.IsChecked=$value}
    Update-Selection
})
$ui.ExitRepair.Add_Click({
    if(!$ui.ExitRepair.IsEnabled){return}
    $ui.Repair.IsChecked=$false
    Reset-View
})
$ui.Repair.Add_Click({
    if($ui.Repair.IsChecked){
        $ui.CursorCheck.IsChecked=$false
        $ui.Full.IsChecked=$ui.Database.IsChecked=$ui.Browser.IsChecked=$false
    }
    Reset-View
})
$ui.CursorCheck.Add_Click({Reset-View})
$ui.Full.Add_Click({Reset-View})
$ui.Browser.Add_Click({Reset-View})
$ui.Helper.Add_Click({
    $folder=Join-Path $PSScriptRoot 'browser'
    $msg="Optional cleanup for one Chrome or Edge profile. This is separate from Windows browser bridges."+[Environment]::NewLine*2+
        "1. Open chrome://extensions or edge://extensions in that profile."+[Environment]::NewLine+
        "2. Enable Developer mode, choose Load unpacked and select the browser folder shown below."+[Environment]::NewLine+
        "3. Click the DeClaude helper in Extensions. Choose what to remove. Remove the helper afterward and restore Developer mode."+[Environment]::NewLine*2+
        $folder+[Environment]::NewLine*2+"Open the folder in Explorer?"
    if([Windows.MessageBox]::Show($window,$msg,'Optional browser cleanup','YesNo','Information') -eq 'Yes'){
        Invoke-Item -LiteralPath $folder
    }
})
$ui.Database.Add_Click({Reset-View})
$ui.AddFolder.Add_Click({
    $picker=New-Object Windows.Forms.FolderBrowserDialog
    $picker.ShowNewFolderButton=$false
    $picker.Description='Choose a local folder for '+$ui.FolderType.Text
    try {
        if($picker.ShowDialog() -eq 'OK'){
            $kind=@('scan','desktop','config','protect')[$ui.FolderType.SelectedIndex]
            if(@($ui.Folders.Items | Where-Object { $_.p -eq $picker.SelectedPath }).Count){return}
            [void]$ui.Folders.Items.Add([pscustomobject]@{type=$kind;p=$picker.SelectedPath;label=$ui.FolderType.Text})
            $ui.Folders.SelectedIndex=$ui.Folders.Items.Count-1
            $ui.RemoveFolder.Visibility='Visible'
            Reset-View
        }
    } finally { $picker.Dispose() }
})
$ui.RemoveFolder.Add_Click({
    if($ui.Folders.SelectedIndex -ge 0){
        $ui.Folders.Items.RemoveAt($ui.Folders.SelectedIndex)
        if(!$ui.Folders.Items.Count){$ui.RemoveFolder.Visibility='Collapsed'}else{$ui.Folders.SelectedIndex=0}
        Reset-View
    }
})
$ui.Warnings.Add_Click({
    $dialog=New-Object Windows.Window
    $dialog.Owner=$window
    $dialog.Title='DeClaude | Scan warnings'
    $dialog.WindowStartupLocation='CenterOwner'
    $dialog.Width=630
    $dialog.Height=370
    $text=New-Object Windows.Controls.TextBox
    $text.IsReadOnly=$true
    $text.TextWrapping='Wrap'
    $text.VerticalScrollBarVisibility='Auto'
    $text.Padding='15'
    $text.Text=$script:response.warnings -join ([Environment]::NewLine*2)
    $dialog.Content=$text
    [void]$dialog.ShowDialog()
})
$ui.Clean.Add_Click({
    if($script:phase -eq 'ready' -and $script:response.blockers.Count){
        $msg='Close these Claude processes?'+[Environment]::NewLine*2+($script:response.blockers -join [Environment]::NewLine)+[Environment]::NewLine*2+'Processes that do not exit will be stopped forcibly. Unsaved work may be lost. Their installation paths will be checked again before removal.'
        if([Windows.MessageBox]::Show($window,$msg,'Confirm process shutdown','YesNo','Warning','No') -ne 'Yes'){return}
        try{
            Set-Phase 'unlocking'
            $ui.Heading.Text='Closing Claude'
            $ui.Status.Text='Rechecking locks and installation paths...'
            Send-Request @{action='unlock';confirm='STOP'}
        }catch{Show-Report 'Unable to rescan' 'Review the message below.' $_.Exception.Message}
        return
    }
    $ids=@($script:boxes | Where-Object IsChecked | ForEach-Object {$_.Tag})
    if(!$ids.Count -or $script:phase -ne 'ready'){return}
    $summary=($script:response.items | Where-Object {$_.id -in $ids} | Group-Object category | ForEach-Object {"$($_.Name)  ($($_.Count))"}) -join [Environment]::NewLine
    $msg="Apply $($ids.Count) selected actions?"+[Environment]::NewLine*2+$summary+[Environment]::NewLine*2+'Deletion is permanent. You may lose local settings and sign-ins. Back up important work first.'
    if(@($script:response.items | Where-Object {$_.id -in $ids -and $_.category -like '*(admin)'}).Count){$msg+=[Environment]::NewLine*2+'Selected service or firewall changes affect this PC. Other accounts may also be affected.'}
    if($ui.Full.IsChecked){$msg+=[Environment]::NewLine*2+'Full cleanup includes selected global Claude data, conversations, memory, skills, plugin installations and skill workspaces. These are not backed up.'}
    if(@($script:response.items | Where-Object {$_.id -in $ids -and $_.category -eq 'Local Storage'}).Count){$msg+=[Environment]::NewLine*2+'The entire selected Local Storage database will be backed up and removed, including non-tracking records.'}
    if($ui.Repair.IsChecked){
        $msg='Back up and remove only the orphaned CoworkVMService registry entries? This is a machine-wide registry repair outside the standard Windows uninstaller. You must restart Windows manually and rescan afterward.'
    }
    if([Windows.MessageBox]::Show($window,$msg,'Confirm cleanup','YesNo','Warning','No') -ne 'Yes'){return}
    try {
        Set-Phase 'applying'
        $ui.Heading.Text='Cleaning selected items'
        $ui.Status.Text='Keep this window open until the report appears.'
        Send-Request @{confirm='REMOVE';ids=$ids}
    } catch {Show-Report 'Cleanup interrupted' 'Scan again to verify changes.' $_.Exception.Message}
})
$window.Add_Closing({param($sender,$eventArgs)
    if($script:phase -in 'applying','unlocking'){$eventArgs.Cancel=$true;return}
    Stop-Preview
})
if($SmokeTest){
    try{
        if($ui.CursorCheck.IsChecked -or $ui.Repair.IsChecked -or $ui.Browser.IsChecked -or $ui.Database.IsChecked -or $ui.Full.IsChecked){throw 'Cleanup options must default to off'}
        [void]$ui.Folders.Items.Add([pscustomobject]@{type='scan';p=$PSScriptRoot;label='Test'})
        Start-Preview
        $timer.Stop()
        if(!$script:pending.Wait(60000)){throw 'Preview timed out'}
        Read-Response
        if(!$ui.Privacy.IsEnabled -or $script:privacyText -notmatch 'Local privacy report'){throw 'Missing privacy report'}
        if($script:phase -ne 'ready'){throw 'Preview failed'}
        Show-Preview ([pscustomobject]@{items=@();hits=@();warnings=@();running=$false})
        if($ui.Heading.Text -ne 'Nothing to remove' -or $ui.Clean.IsEnabled){throw 'Empty preview offered cleanup'}
        Show-Preview ([pscustomobject]@{items=@();hits=@();warnings=@('Unreadable');running=$false})
        if($ui.Heading.Text -ne 'Scan needs review' -or $ui.Clean.IsEnabled){throw 'Warning not visible'}
        if(!$script:boxes.Count){
            Show-Preview ([pscustomobject]@{items=@([pscustomobject]@{category='Cache';detail='Example';p='Example';id=0});hits=@();warnings=@();running=$false})
        }
        $ui.Toggle.RaiseEvent((New-Object Windows.RoutedEventArgs ([Windows.Controls.Button]::ClickEvent)))
        if($ui.Clean.IsEnabled){throw 'Empty selection enabled cleanup'}
        $ui.Repair.IsChecked=$true
        Reset-View
        if($ui.CursorCheck.IsEnabled -or $ui.Full.IsEnabled -or $ui.Database.IsEnabled -or $ui.Browser.IsEnabled){throw 'Repair must be isolated'}
        Show-Report 'Cleanup report' 'Test' @('Registration removed. Restart Windows.')
        if($ui.Heading.Text -ne 'Restart required'){throw 'Missing restart instruction'}
        foreach($scenario in 'finished','empty','warning','eligible','error'){
            $ui.Repair.IsChecked=$true
            if($scenario -ne 'finished'){
                Reset-View
                Set-Phase 'scanning'
                if($ui.ExitRepair.IsEnabled){throw 'Exit available during scan'}
                if($scenario -eq 'error'){
                    Show-Report 'Scan unavailable' 'Test' 'Simulated error'
                }else{
                    $sample=@{items=@();hits=@();warnings=@();running=$false;blockers=@()}
                    if($scenario -eq 'warning'){$sample.warnings=@('Administrator required')}
                    if($scenario -eq 'eligible'){$sample.items=@([pscustomobject]@{category='Repair';detail='Example';p='Example';id=0})}
                    Show-Preview ([pscustomobject]$sample)
                    if($ui.Clean.IsEnabled -ne ($scenario -eq 'eligible')){throw 'Wrong repair selection state'}
                }
            }
            if(!$ui.ExitRepair.IsEnabled -or $ui.ExitRepair.Visibility -ne 'Visible' -or $ui.Full.IsEnabled){throw 'Missing repair exit or mixed modes'}
            $ui.ExitRepair.RaiseEvent((New-Object Windows.RoutedEventArgs ([Windows.Controls.Button]::ClickEvent)))
            if($ui.Repair.IsChecked -or $script:phase -ne 'idle' -or $ui.Clean.IsEnabled -or $script:response -or $script:boxes.Count){throw 'Stale repair preview'}
            foreach($key in 'Full','Database','Browser','CursorCheck','AddFolder','Folders','Helper','Scan'){
                if(!$ui[$key].IsEnabled){throw "Control still disabled: $key"}
            }
        }
        Write-Output 'GUI preview and selection passed'
    }finally{Stop-Preview}
}else{[void]$window.ShowDialog()}
