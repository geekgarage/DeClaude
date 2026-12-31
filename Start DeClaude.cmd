@echo off
setlocal
cd /d "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -STA -WindowStyle Hidden -File "%~dp0Desktop.ps1"
if errorlevel 1 (
  echo DeClaude could not start. Check the Windows setup instructions in README.md.
  pause
)
