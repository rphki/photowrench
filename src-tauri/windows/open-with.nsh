; Lists PhotoWrench under "Open with" without making it the default app, which Tauri's own file
; associations would do. Keep the extensions in step with open-with.wxs and IMAGE_EXTENSIONS.

!macro EACH_IMAGE_EXTENSION MACRO
  !insertmacro ${MACRO} "jpg"
  !insertmacro ${MACRO} "jpeg"
  !insertmacro ${MACRO} "png"
  !insertmacro ${MACRO} "tif"
  !insertmacro ${MACRO} "tiff"
  !insertmacro ${MACRO} "webp"
  !insertmacro ${MACRO} "gif"
  !insertmacro ${MACRO} "bmp"
!macroend

!macro ADD_OPEN_WITH EXT
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "PhotoWrench.Image" ""
!macroend

!macro REMOVE_OPEN_WITH EXT
  DeleteRegValue SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "PhotoWrench.Image"
!macroend

; SHChangeNotify(SHCNE_ASSOCCHANGED) makes Explorer read the entries again.
!macro REFRESH_EXPLORER
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\PhotoWrench.Image" "" "Image"
  WriteRegStr SHCTX "Software\Classes\PhotoWrench.Image\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHCTX "Software\Classes\PhotoWrench.Image\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  !insertmacro EACH_IMAGE_EXTENSION ADD_OPEN_WITH
  !insertmacro REFRESH_EXPLORER
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro EACH_IMAGE_EXTENSION REMOVE_OPEN_WITH
  DeleteRegKey SHCTX "Software\Classes\PhotoWrench.Image"
  !insertmacro REFRESH_EXPLORER
!macroend
