@echo off
chcp 65001 >nul
title Marmara Hava - yerel sunucu
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo.
  echo Python bulunamadi. https://www.python.org/downloads/ adresinden kurup tekrar dene.
  echo.
  pause
  exit /b 1
)

echo.
echo   Marmara Hava baslatiliyor...
echo   Adres: http://127.0.0.1:8080
echo   Kapatmak icin bu pencereyi kapat veya Ctrl+C bas.
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8080'"
python -m http.server 8080 --bind 127.0.0.1
pause
