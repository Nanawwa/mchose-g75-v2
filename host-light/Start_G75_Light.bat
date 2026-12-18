@echo off
chcp 65001 >nul
cd /d "%~dp0"
python g75_light.py --gui
if errorlevel 1 pause
