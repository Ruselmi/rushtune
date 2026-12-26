Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)

shellExe = scriptDir & "\Rushtify.exe"
engineExe = scriptDir & "\rushtify-engine.exe"
legacyExe = scriptDir & "\rushtify.exe"

' Utamakan shell desktop Tauri (WebView2): ia menyalakan & mematikan engine sendiri.
If fso.FileExists(shellExe) And fso.FileExists(engineExe) Then
    WshShell.Run """" & shellExe & """", 1, False
ElseIf fso.FileExists(legacyExe) Then
    WshShell.Run """" & legacyExe & """", 0, False
ElseIf fso.FileExists(shellExe) Then
    WshShell.Run """" & shellExe & """", 1, False
Else
    MsgBox "Rushtify.exe tidak ditemukan di folder ini!", 16, "Rushtify Error"
End If
