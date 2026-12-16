@echo off
setlocal
powershell -NoProfile -WindowStyle Hidden -Command "$c = New-Object System.Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 47777); $c.Close() } catch { Start-Process -FilePath 'node' -ArgumentList '\"%~dp0ultron-device-agent.js\"' -WindowStyle Hidden }"
