; What Tauri's installer does not do by itself.

; No windows: you open the download, and Blackdrop drops in and introduces itself. (The uninstaller still asks.)
SilentInstall silent
!macro NSIS_HOOK_POSTINSTALL
  ${If} $UpdateMode <> 1 ; after an update the installer opens it anyway (/R)
    nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
  ${EndIf}
!macroend

; Blackdrop keeps what it writes beside its exe, not in AppData.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    ; Closed a moment ago, its web view still holds on to its files: 10 seconds at most.
    ${For} $R0 1 20
      RMDir /r "$INSTDIR\blackdrop-data"
      ${IfNot} ${FileExists} "$INSTDIR\blackdrop-data\*.*"
        ${ExitFor}
      ${EndIf}
      Sleep 500
    ${Next}
    Delete "$INSTDIR\blackdrop-*.txt"
    Delete "$INSTDIR\blackdrop-settings.json"
    RMDir "$INSTDIR" ; only when nothing of yours is left in it
  ${EndIf}
!macroend
