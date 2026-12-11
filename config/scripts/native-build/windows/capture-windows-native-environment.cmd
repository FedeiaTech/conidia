@echo off
chcp 65001 >nul
call "%CONIDIA_WINDOWS_VSDEVCMD%" -no_logo -arch=%CONIDIA_WINDOWS_NATIVE_ARCH% -host_arch=%CONIDIA_WINDOWS_NATIVE_ARCH%
if errorlevel 1 exit /b 1
echo CONIDIA_WINDOWS_NATIVE_ENVIRONMENT
set
