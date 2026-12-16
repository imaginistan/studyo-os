@echo off
chcp 65001 >nul
title Studyo OS - Bagimsiz Film ve Kultur Studyosu
cd /d "%~dp0"
echo ==================================================
echo   STUDYO OS BASLATILIYOR (http://localhost:3333)
echo ==================================================
where node >nul 2>nul || (echo Node.js bulunamadi. https://nodejs.org adresinden Node.js 22+ kurun. & pause & exit /b 1)
if not exist node_modules (
    echo Ilk kurulum yapiliyor, lutfen bekleyin...
    call npm install || (pause & exit /b 1)
)
node -e "require('better-sqlite3')(':memory:')" >nul 2>nul || (
    echo Veritabani modulu bu bilgisayar icin hazirlaniyor...
    call npm rebuild better-sqlite3
)
call npm run db:init || (pause & exit /b 1)
start "" http://localhost:3333
call npm run dev
pause
