@echo off
SETLOCAL

:: Folder: first argument, then the folder SpotX installed to, then the default one
set "SPOTIFY_PATH=%~1"
if defined SPOTIFY_PATH if not exist "%SPOTIFY_PATH%\Spotify.exe" (
    echo Spotify was not found in "%SPOTIFY_PATH%"
    pause
    exit /b 1
)
if not defined SPOTIFY_PATH for /f "tokens=2,*" %%a in ('reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Spotify" /v InstallLocation 2^>nul ^| find "InstallLocation"') do set "SPOTIFY_PATH=%%b"
if not exist "%SPOTIFY_PATH%\Spotify.exe" set "SPOTIFY_PATH=%Appdata%\Spotify"
echo Removing the patch from "%SPOTIFY_PATH%"

if exist "%SPOTIFY_PATH%\chrome_elf.dll.bak" ( 
    del /s /q "%SPOTIFY_PATH%\chrome_elf.dll" > NUL 2>&1
    move "%SPOTIFY_PATH%\chrome_elf.dll.bak" "%SPOTIFY_PATH%\chrome_elf.dll" > NUL 2>&1
)

if exist "%SPOTIFY_PATH%\Spotify.dll.bak" ( 
    del /s /q "%SPOTIFY_PATH%\Spotify.dll" > NUL 2>&1
    move "%SPOTIFY_PATH%\Spotify.dll.bak" "%SPOTIFY_PATH%\Spotify.dll" > NUL 2>&1
)

if exist "%SPOTIFY_PATH%\Spotify.bak" ( 
    del /s /q "%SPOTIFY_PATH%\Spotify.exe" > NUL 2>&1
    move "%SPOTIFY_PATH%\Spotify.bak" "%SPOTIFY_PATH%\Spotify.exe" > NUL 2>&1
)

if exist "%SPOTIFY_PATH%\Apps\xpui.bak" (
    del /s /q "%SPOTIFY_PATH%\Apps\xpui.spa" > NUL 2>&1
    move "%SPOTIFY_PATH%\Apps\xpui.bak" "%SPOTIFY_PATH%\Apps\xpui.spa" > NUL 2>&1
) 

if exist "%temp%\SpotX_Temp*" (
    for /d %%i in ("%temp%\SpotX_Temp*") do (
        rd /s/q "%%i" > NUL 2>&1
    )
)

echo Patch successfully removed
pause