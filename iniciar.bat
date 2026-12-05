@echo off
title Vid Lote
cd /d "%~dp0"
rem Usa o primeiro Python que tem o FastAPI instalado (o "python" do PATH pode ser outra versao sem ele).
for %%P in ("%LOCALAPPDATA%\Python\bin\python.exe" py python) do (
  %%P -c "import fastapi" >nul 2>nul && (
    %%P iniciar.py
    if errorlevel 1 pause
    exit /b
  )
)
echo Nao achei um Python com o FastAPI instalado. Instale com: pip install fastapi uvicorn pillow numpy
pause
