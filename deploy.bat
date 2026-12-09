@echo off
setlocal

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
set "RESULT=%ERRORLEVEL%"

if not "%RESULT%"=="0" echo Deployment failed. Review the message above.
exit /b %RESULT%
