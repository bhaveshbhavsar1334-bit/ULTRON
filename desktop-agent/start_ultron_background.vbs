Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

agentDir = fso.GetParentFolderName(WScript.ScriptFullName)
agentScript = agentDir & "\ultron-device-agent.js"
nodeExe = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
    nodeExe = "node"
End If

' Silently ensure the ULTRON Local Device Control Agent is active on 127.0.0.1:47777
checkCmd = "powershell -NoProfile -WindowStyle Hidden -Command ""$c = New-Object System.Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 47777); $c.Close(); exit 0 } catch { exit 1 }"""
isUp = shell.Run(checkCmd, 0, True)
If isUp <> 0 Then
    shell.Run """" & nodeExe & """ """ & agentScript & """", 0, False
End If
