@echo off
setlocal
powershell -NoProfile -Command "if (-not (Test-NetConnection -ComputerName 127.0.0.1 -Port 47777 -InformationLevel Quiet -WarningAction SilentlyContinue)) { Start-Process -FilePath 'node' -ArgumentList '\"%~dp0ultron-device-agent.js\"' -WindowStyle Hidden }"
