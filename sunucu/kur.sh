#!/usr/bin/env bash
# Stüdyo OS'u 7/24 açık bir Linux sunucuya kurar: otomatik HTTPS, parola, yazı odası eşitleme.
# Kullanım (sunucuda, depo klasöründe):  bash sunucu/kur.sh
set -euo pipefail
cd "$(dirname "$0")"

echo "== Stüdyo OS sunucu kurulumu =="

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker kuruluyor (resmî betik, sudo ister)…"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
  echo "Docker kuruldu. Oturumu kapatıp açın (ya da 'newgrp docker'), sonra bu betiği yeniden çalıştırın."
  exit 0
fi

if [ -f .env ]; then
  echo "sunucu/.env zaten var; değerler korunuyor. Baştan kurmak için dosyayı silin."
else
  read -rp "Alan adı (ör. oda.studyo-os.org): " ALAN
  read -rp "Giriş kullanıcı adı [studyo]: " KUL; KUL=${KUL:-studyo}
  read -rsp "Giriş parolası (en az 12 karakter): " PAR; echo
  [ ${#PAR} -ge 12 ] || { echo "Parola en az 12 karakter olmalı."; exit 1; }
  OZET=$(docker run --rm caddy:2 caddy hash-password --plaintext "$PAR")
  read -rp "Yapay zekâ bu sunucuda Ollama ile mi çalışsın? (e/h) [e]: " AI; AI=${AI:-e}
  umask 077
  {
    echo "ALAN_ADI=$ALAN"
    echo "KULLANICI=$KUL"
    # Tek tırnak: özet içindeki $ işaretleri olduğu gibi kalır
    echo "PAROLA_OZETI='$OZET'"
    if [ "$AI" = "e" ]; then echo "COMPOSE_PROFILES=yapay-zeka"; else echo "OLLAMA_BASE_URL="; fi
    echo "# Bulut anahtarları (isteğe bağlı):"
    echo "# OPENROUTER_API_KEY="
    echo "# ANTHROPIC_API_KEY="
    echo "# GOOGLE_GENERATIVE_AI_API_KEY="
  } > .env
fi

mkdir -p veri/studyo/yazi-odasi veri/syncthing veri/caddy veri/ollama
# Uygulama ve Syncthing 1000 numaralı kullanıcıyla yazar
sudo chown -R 1000:1000 veri/studyo veri/syncthing 2>/dev/null || chown -R 1000:1000 veri/studyo veri/syncthing || true

docker compose up -d --build

if grep -q "COMPOSE_PROFILES=yapay-zeka" .env; then
  echo "Yerel model indiriliyor (gemma4:e4b, birkaç GB; bir kez)…"
  docker compose exec -T ollama ollama pull gemma4:e4b || echo "Model sonra indirilebilir: docker compose exec ollama ollama pull gemma4:e4b"
fi

ALAN=$(grep ^ALAN_ADI= .env | cut -d= -f2)
cat <<MSG

Hazır. Tarayıcıda: https://$ALAN
(Alan adının DNS A kaydı bu sunucunun IP'sine yönelmiş olmalı; sertifika ilk açılışta kendiliğinden alınır.)

Yazı odasını laptoplarla eşitlemek için (bir kez):
  1. Bu bilgisayarda:   ssh -L 8384:127.0.0.1:8384 <kullanıcı>@<sunucu-ip>
  2. Tarayıcıda http://127.0.0.1:8384 → Syncthing'de laptopların cihaz kimliğini ekleyin,
     "kanin-izinde-yazi-odasi" klasörünü /var/syncthing/yazi-odasi/kanin-izinde yoluna kabul edin.
  3. Stüdyo OS'ta projeyi açınca "…odasına bağlan" önerisi gelir.
MSG
