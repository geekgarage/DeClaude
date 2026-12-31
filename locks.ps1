# Windows Restart Manager finds owners of sharing violations. Never call RmShutdown.
function Find-LockedFiles([string[]]$Paths) {
    if (!$Paths.Count) { return }
    Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class DeClaudeLocks {
    [StructLayout(LayoutKind.Sequential)]
    public struct UniqueProcess {
        public int pid;
        public System.Runtime.InteropServices.ComTypes.FILETIME start;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct Owner {
        public UniqueProcess process;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=256)] public string app;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=64)] public string service;
        public uint type, status, session;
        [MarshalAs(UnmanagedType.Bool)] public bool restartable;
    }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern SafeFileHandle CreateFile(string path,uint access,uint share,IntPtr security,uint mode,uint flags,IntPtr template);
    [DllImport("rstrtmgr.dll",CharSet=CharSet.Unicode)]
    static extern int RmStartSession(out uint session,uint flags,StringBuilder key);
    [DllImport("rstrtmgr.dll",CharSet=CharSet.Unicode)]
    static extern int RmRegisterResources(uint session,uint count,string[] names,uint n,IntPtr apps,uint s,IntPtr services);
    [DllImport("rstrtmgr.dll")]
    static extern int RmGetList(uint session,out uint needed,ref uint count,[In,Out] Owner[] owners,ref uint why);
    [DllImport("rstrtmgr.dll")]
    static extern int RmEndSession(uint session);
    public static bool Blocked(string file) {
        // OPEN_EXISTING with full sharing, no write, truncate, or delete-on-close flag.
        using (var h = CreateFile(file,0x10000 | 0x80000000,7,IntPtr.Zero,3,0,IntPtr.Zero)) {
            int error = Marshal.GetLastWin32Error();
            return h.IsInvalid && (error == 32 || error == 33);
        }
    }
    public static Owner[] Owners(string file) {
        uint session;
        int code=RmStartSession(out session,0,new StringBuilder(33));
        if(code!=0) throw new System.ComponentModel.Win32Exception(code);
        try {
            code=RmRegisterResources(session,1,new string[]{file},0,IntPtr.Zero,0,IntPtr.Zero);
            if(code!=0) throw new System.ComponentModel.Win32Exception(code);
            uint count=0,needed,why=0;
            Owner[] entries=null;
            for(int i=0;i<4;i++){
                code=RmGetList(session,out needed,ref count,entries,ref why);
                if(code==0) {
                    if(count==0) return new Owner[0];
                    Array.Resize(ref entries,(int)count);
                    return entries;
                }
                if(code!=234) break;
                count=needed;
                entries=new Owner[count];
            }
            throw new System.ComponentModel.Win32Exception(code);
        } finally { RmEndSession(session); }
    }
}
"@
    foreach($file in $Paths) {
        if (![DeClaudeLocks]::Blocked($file)) { continue }
        $owners = @([DeClaudeLocks]::Owners($file))
        if (!$owners.Count) { [pscustomobject]@{file=$file; processId=0} }
        foreach($entry in $owners) {
            [pscustomobject]@{file=$file; processId=$entry.process.pid}
        }
    }
}

function Get-ClaudeProcessInfo([Diagnostics.Process]$Process) {
    $result=[ordered]@{id=$Process.Id; name=$Process.ProcessName; path=''; started=''; allowed=$false}
    try {
        $result.path=$Process.MainModule.FileName
        $result.started=$Process.StartTime.ToUniversalTime().Ticks.ToString()
        $info=$Process.MainModule.FileVersionInfo
        if ($Process.ProcessName -in 'claude','claude-desktop','claude-code' -and
            $info.ProductName -in 'Claude','Claude Desktop','Claude Code' -and
            ($info.CompanyName -match 'Anthropic' -or $info.ProductName -eq 'Claude Code') -and
            $Process.SessionId -eq [Diagnostics.Process]::GetCurrentProcess().SessionId) {
            $instance=Get-CimInstance Win32_Process -Filter "ProcessId=$($Process.Id)"
            $owner=Invoke-CimMethod -InputObject $instance -MethodName GetOwnerSid
            $result.allowed=($owner.ReturnValue -eq 0 -and $owner.Sid -eq [Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
        }
    } catch { $result.allowed=$false }
    [pscustomobject]$result
}

function Stop-ReviewedClaude($Reviewed) {
    $proc=Get-Process -Id $Reviewed.id -ErrorAction SilentlyContinue
    if(!$proc){return}
    # Hold a handle while checking identity to avoid targeting a reused PID.
    $null=$proc.Handle
    $live=Get-ClaudeProcessInfo $proc
    if(!$live.allowed -or $live.path -ne $Reviewed.path -or $live.started -ne $Reviewed.started){
        throw "Refusing to stop changed or unverified process $($Reviewed.id)"
    }
    if(!$proc.HasExited){
        if($proc.CloseMainWindow() -and $proc.WaitForExit(5000)){return}
        if(!$proc.HasExited){$proc.Kill()}
        if(!$proc.WaitForExit(5000)){throw "Could not stop PID $($proc.Id)"}
    }
}
