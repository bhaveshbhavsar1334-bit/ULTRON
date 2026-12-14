@echo off
setlocal
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
set "APP_URL=https://ultron-123.vercel.app"

if exist "%CHROME%" (
    start "" "%CHROME%" --app=%APP_URL% --window-size=1280,820 --new-window
    exit /b 0
)
if exist "%EDGE%" (
    start "" "%EDGE%" --app=%APP_URL% --window-size=1280,820 --new-window
    exit /b 0
)
start "" "%APP_URL%"
