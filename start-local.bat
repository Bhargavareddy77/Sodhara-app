@echo off
title J.A.R.V.I.S. v4 Local Server + Desktop Bridge
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
    python local-server.py 8080
) else (
    py local-server.py 8080
)
pause
