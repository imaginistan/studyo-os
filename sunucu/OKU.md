# Stüdyo OS'u sabit bir adreste çalıştırmak

Stüdyo OS yerelde (`baslat.sh`, USB) çalışır. Laptop kapalıyken de her yerden tarayıcıyla açılsın
istiyorsanız, uygulamayı 7/24 açık bir makineye kurarsınız. Bu klasör o kurulumu tek komuta indirir.

## Ne kurulur

| Parça | Görev |
|---|---|
| **studyo** | Stüdyo OS'un kendisi (veri: `sunucu/veri/studyo/`) |
| **caddy** | Alan adı için otomatik HTTPS ve **parola** (uygulamada henüz giriş ekranı yok; adres açıkta kalmasın) |
| **syncthing** | Yazı odası klasörünü laptoplarla eşitler; çevrimdışı yazılan sahneler bağlanınca buluşur |
| **ollama** (isteğe bağlı) | Yerel yapay zekâ, ücretsiz; bulut anahtarı girerseniz gerekmez |

## Makine seçenekleri

- **Oracle Cloud Always Free:** ücretsiz, 2 ARM çekirdek / 12 GB (2026 sınırı). Kayıtta kart doğrulaması var, ücret çekilmez.
- **Hetzner CX/CAX küçük sunucu:** ayda birkaç avro, kesintisiz.
- **Evde sürekli açık eski bir bilgisayar:** ücretsiz; 80/443 portlarını yönlendirmek ya da tünel gerekir.

Ubuntu/Debian önerilir. 80, 443 ve 22000 portları açık olmalı (Oracle'da "Security List" ve sunucudaki güvenlik duvarı).

## Kurulum

1. Alan adının DNS'ine bir **A kaydı** ekleyin: `oda` → sunucunun IP adresi (studyo-os.org Vercel'de: Domains → studyo-os.org → DNS Records).
2. Sunucuda:
   ```bash
   git clone https://github.com/kayaesatt-byte/studyo-os.git && cd studyo-os
   bash sunucu/kur.sh
   ```
   Betik alan adını, kullanıcı adını ve parolayı sorar; parolanın yalnızca özeti `sunucu/.env`'e yazılır.
3. `https://oda.studyo-os.org` açılır, tarayıcı parolayı sorar ve hatırlar.

## Güncelleme

```bash
git pull && docker compose -f sunucu/docker-compose.yml up -d --build
```

## Güvenlik notları

- API anahtarlarını Ayarlar ekranından yazmak yalnızca uygulamanın kendi bilgisayarından mümkündür; sunucuda anahtarlar `sunucu/.env` içine yazılır.
- Syncthing yönetim ekranı dışarıya kapalıdır; SSH tüneliyle açılır (`kur.sh` sonunda yazar).
- Parolayı değiştirmek için `sunucu/.env` içindeki `PAROLA_OZETI` satırını silip `kur.sh`'yi yeniden çalıştırmak yerine:
  `docker run --rm caddy:2 caddy hash-password` ile yeni özet üretip satıra tek tırnak içinde yazın, sonra `docker compose -f sunucu/docker-compose.yml up -d`.
