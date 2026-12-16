#!/usr/bin/env bash
# Stüdyo OS — Mac/Linux tek tıkla başlatıcı
cd "$(dirname "$0")" || exit 1
echo "=================================================="
echo "  STUDYO OS BASLATILIYOR (http://localhost:3333)"
echo "=================================================="
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js bulunamadi. Lutfen https://nodejs.org adresinden Node.js 22+ kurun."
  exit 1
fi
if [ ! -d "node_modules" ]; then
  echo "Ilk kurulum yapiliyor, lutfen bekleyin..."
  npm install || exit 1
fi
# USB ile baska bir isletim sisteminden gelindiyse SQLite modulunu bu makine icin yeniden derle
if ! node -e "require('better-sqlite3')(':memory:')" >/dev/null 2>&1; then
  echo "Veritabani modulu bu bilgisayar icin hazirlaniyor..."
  npm rebuild better-sqlite3 || exit 1
fi
npm run db:init || exit 1
(sleep 4 && (open http://localhost:3333 2>/dev/null || xdg-open http://localhost:3333 2>/dev/null)) &
npm run dev
