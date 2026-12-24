@echo off
setlocal
title SafeRoute - Smart Evacuation Planner
cd /d "%~dp0"

echo ==========================================
echo       SAFEROUTE SMART EVACUATION
echo ==========================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo ERROR: Python was not found. Install Python 3 and enable "Add Python to PATH".
  pause
  exit /b 1
)

if not exist "venv\Scripts\activate.bat" (
  echo Creating virtual environment...
  python -m venv venv
  if errorlevel 1 (
    echo ERROR: Could not create virtual environment.
    pause
    exit /b 1
  )
)

call "venv\Scripts\activate.bat"

echo Installing required packages...
python -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 (
  echo ERROR: Package installation failed. Check your internet connection.
  pause
  exit /b 1
)

for %%F in (app.py index.html style.css script.js) do (
  if not exist "%%F" (
    echo ERROR: Missing file %%F
    pause
    exit /b 1
  )
)

echo.
echo SafeRoute is starting at http://127.0.0.1:5000
echo Close Arduino Serial Monitor before connecting the ESP8266.
echo Keep this window open. Press CTRL+C to stop.
echo.

start "" http://127.0.0.1:5000
python app.py

echo.
echo SafeRoute stopped.
pause
endlocal
