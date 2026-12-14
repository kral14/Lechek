# Ləçək API

Bu repoda hesablar, oyun gedişi, mağaza, laboratoriya və nailiyyətlər üçün API var. Docker yalnız API-ni işə salır. Unity layihəsi və WebGL faylları ayrıca saxlanılır.

## VM-də ilk quraşdırma

VM-də Git, Docker Engine və Docker Compose v2, həmçinin xarici PostgreSQL bazasına çıxış lazımdır. Baza istifadəçisinin `lechek` sxemini və cədvəlləri yaratmaq, sonradan onları yeniləmək icazəsi olmalıdır.

```sh
git clone https://github.com/kral14/Lechek.git
cd Lechek
umask 077
cp -n .env.example .env
chmod 600 .env
nano .env
```

`DATABASE_URL` sətrində nümunəni öz PostgreSQL bağlantınla əvəz et. `.env` yalnız VM-də qalmalıdır. `sslmode=require` bağlantını şifrələyir. Serverin sertifikatını yoxlamaq üçün sertifikata uyğun host və `sslmode=verify-full` seç. Lazım olsa öz sertifikat mərkəzinin PEM mətnini `DB_CA` dəyişəninə yaz və sətirləri `\n` ilə ayır.

```sh
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:8096/api/health
```

Cavab `{"ok":true}` olmalıdır. Kök ünvanın `404` qaytarması normaldır. Xəta baş verərsə `docker compose logs --tail 60 game` ilə qeydləri yoxla.

## Domensiz sınaq

`BIND=127.0.0.1` və `PORT=8096` saxla. Kompüterdə SSH tuneli aç və sınaq boyu həmin terminalı açıq saxla. `user` və `VM_IP` hissələrini dəyiş.

```sh
ssh -N -L 18096:127.0.0.1:8096 user@VM_IP
```

Kompüterdə [API-ni yoxla](http://127.0.0.1:18096/api/health). Windows oyununu işə salmaq üçün ayrı PowerShell pəncərəsində oyunun qovluğuna keç və bu əmrləri icra et.

```powershell
$env:LECHEK_API = "http://127.0.0.1:18096"
.\Lechek.exe
```

Tunel yalnız həmin kompüter üçün işləyir. İctimai giriş üçün etibarlı HTTPS qur və proksidə `/api/` sorğularını yol adını saxlayaraq `127.0.0.1:8096` ünvanına yönəlt. WebGL müştərisini eyni HTTPS ünvanında yerləşdir. `COOKIE_SECURE=true` saxla. Yalnız lokal HTTP brauzer sınağı üçün `false` seç. Giriş məlumatlarını açıq HTTP ilə internetdən göndərmə.

## Hesablar və yaddaş

- Başlanğıcda API `lechek.players`, `lechek.sessions` və `lechek.achievements` cədvəllərini hazırlayır. Köhnə versiyadan keçəndə hər hesabda bitmə vaxtı ən gec olan sessiya saxlanılır. Köhnə medalların qazanılma tarixi məlum olmadığı üçün həmin tarixlər boş qalır.
- `players.profile` altı ada üzrə gedişi, rekordları, statistikaları, elmasları, çiçəkləri, dəstəni, effektləri və laboratoriyanı saxlayır. İlk dəfə qazanılan hər medal eyni tranzaksiyada ayrıca qeyd olunur.
- Sağlamlıq yoxlamasından başqa sorğularda `X-Lechek: native` və ya `X-Lechek: web` tələb olunur. POST sorğuları JSON qəbul edir. `POST /api/register` və `POST /api/login` üçün `name` və `password` göndərilir. Tətbiq `Authorization: Bearer <token>`, brauzer HttpOnly kukisi istifadə edir.
- Yeni giriş köhnə sessiyanı dərhal əvəz edir. `GET /api/session` etibarsız sessiyada `401` qaytarır. `GET /api/me` profili oxuyur və sessiyanı 180 gün uzadır. `GET /api/achievements` medal nömrələrini və tarixləri qaytarır. `POST /api/logout` yalnız göndərilən sessiyanı ləğv edir.
- `POST /api/save`, `/api/flower`, `/api/cast` və `/api/lab` üçün profilin cari `rev` dəyərini göndər. `409` cavabında profili yenidən oxu. `401` cavabında giriş ekranına qayıt.

## Yeniləmə

Yeniləmədən əvvəl PostgreSQL ehtiyat nüsxəsini yoxla. VM-də repozitoriyanın qovluğunda bu əmrləri icra et.

```sh
git pull --ff-only
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:8096/api/health
```

`docker compose down` API-ni dayandırır. Oyunçu məlumatları xarici PostgreSQL bazasında qalır.
