@echo off
setlocal
cd /d "%~dp0"

if exist "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not defined PYTHON if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PYTHON if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"

where py >nul 2>nul
if not defined PYTHON if %errorlevel%==0 (
  py -3 -m venv .venv 2>nul
  if exist ".venv\Scripts\python.exe" goto setup
)

where python >nul 2>nul
if not defined PYTHON if %errorlevel%==0 (
  python -m venv .venv
  if exist ".venv\Scripts\python.exe" goto setup
)

if defined PYTHON (
  "%PYTHON%" -m venv .venv
  if exist ".venv\Scripts\python.exe" goto setup
)

echo Python 3 is required. Install Python 3.12 or newer from https://www.python.org/downloads/
echo Select "Add python.exe to PATH" during installation, then run this file again.
pause
exit /b 1

:setup
".venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto failed
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto failed
".venv\Scripts\python.exe" manage.py migrate
if errorlevel 1 goto failed
echo.
echo Classroom server starting on this computer and your local network.
echo On this computer: http://127.0.0.1:8000/
echo On another device on the same Wi-Fi: http://192.168.1.62:8000/
echo Do not expose this development server directly to the public internet.
echo Create a teacher in another terminal with: .venv\Scripts\python.exe manage.py createsuperuser
echo Student accounts can register from the sign-in page.
echo Press Ctrl+C to stop the server.
".venv\Scripts\python.exe" manage.py runserver 0.0.0.0:8000
exit /b %errorlevel%

:failed
echo.
echo Setup failed. Read the error above, correct it, and run run.bat again.
pause
exit /b 1
