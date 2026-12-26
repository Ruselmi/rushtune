@echo off
title Rushtify - Music Core
cd /d "%~dp0"

echo ========================================================
echo   RUSHTIFY: NEXT-GEN MULTI-PLATFORM MUSIC CORE (v2.0.0)
echo   Shell desktop Tauri 2 (WebView2) + engine Rust + SQLite
echo ========================================================
echo.

rem Shell Tauri menyalakan engine lokal (rushtify-engine.exe) sendiri
rem dan mematikannya lagi saat jendela ditutup.
if exist "Rushtify.exe" if exist "rushtify-engine.exe" (
    start "" "Rushtify.exe"
    echo Jendela Rushtify dibuka.
    exit /b 0
)

rem Fallback: engine Rust langsung (otomatis mencari shell Tauri / browser).
if exist "rushtify.exe" (
    start "" "rushtify.exe"
) else if exist "Rushtify.exe" (
    start "" "Rushtify.exe"
) else (
    echo [ERROR] Rushtify.exe tidak ditemukan di folder ini!
    pause
    exit /b 1
)

echo Rushtify aktif di http://127.0.0.1:7180
