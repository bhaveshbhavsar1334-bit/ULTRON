Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

agentDir = fso.GetParentFolderName(WScript.ScriptFullName)
rootDir = fso.GetParentFolderName(agentDir)
agentScript = agentDir & "\ultron-device-agent.js"
nodeExe = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
    nodeExe = "node"
End If

' Start Local Device Control Agent silently (WindowStyle 0) if port 47777 is not listening yet
checkCmd = "powershell -NoProfile -WindowStyle Hidden -Command ""$c = New-Object System.Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 47777); $c.Close(); exit 0 } catch { exit 1 }"""
isUp = shell.Run(checkCmd, 0, True)
If isUp <> 0 Then
    shell.Run """" & nodeExe & """ """ & agentScript & """", 0, False
    WScript.Sleep 900
End If

' Launch ULTRON App window immediately with zero loading delay
chromePath = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe"
edgePath = shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe"
appUrl = "https://ultron-123.vercel.app"

If fso.FileExists(chromePath) Then
    shell.Run """" & chromePath & """ --app=" & appUrl & " --window-size=1280,820 --new-window", 1, False
ElseIf fso.FileExists(edgePath) Then
    shell.Run """" & edgePath & """ --app=" & appUrl & " --window-size=1280,820 --new-window", 1, False
Else
    shell.Run appUrl, 1, False
End If
