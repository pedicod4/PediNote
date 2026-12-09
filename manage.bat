@echo off
chcp 65001 >nul
set "PS=powershell"
where pwsh >nul 2>nul && set "PS=pwsh"
%PS% -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0manage.ps1"
if errorlevel 1 pause