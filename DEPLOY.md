# Ləçək API

Docker həm API-ni, həm də Ləçək WebGL oyununu eyni ünvanda işə salır. Safari-də əsas ünvanı aç, Paylaş menyusundan Ana ekrana əlavə et seç. İlk açılış üçün internet lazımdır.

WebGL yığımından sonra layihənin kökündə `node Release/WebData.mjs pack` işlət. Oyun məlumatı Git üçün 40 MiB hissələrə ayrılır. Docker yığım zamanı hissələri birləşdirir və faylın SHA-256 dəyərini yoxlayır. Lokal sınaq üçün repodan endirdikdən sonra `node Release/WebData.mjs unpack` və `node Tests/WebLaunch.mjs` işlət. Test üçün server qovluğunda inkişaf asılılıqları və kompüterdə Chrome lazımdır.

## MasterDeploy ilə quraşdırma

Tətbiqin Docker adını kiçik hərflərlə `lechek` yaz. `kral14/Lechek` reposunun `main` budağını və kökdəki `Dockerfile` faylını seç. Entrypoint və Command sahələrini boş saxla. Panel mühit dəyişənlərini birbaşa konteynerə verirsə, VM-də ayrıca `.env` faylı yaratmağa ehtiyac yoxdur.

1. `DATABASE_URL` üçün PostgreSQL bağlantısını paneldə məxfi dəyişən kimi saxla.
2. Panel `PORT=8082` ötürürsə, xarici və daxili portu `8082` seç. Panel daxili portu `8080` olaraq sabitləyirsə, konteynerdə `PORT=8080` seç və xarici portu `8082` saxla. `PORT` verilməyəndə API konteynerdə `8080` dinləyir.
3. Yenidən yığ və yayımla. Loqda `Lechek API listening on 8082` sətrindəki port panelin daxili portu ilə uyğun gəlməlidir.
4. Sağlamlıq yoxlaması üçün `GET /api/health` istifadə et. `GET /` oyun səhifəsini açır. Hesaba giriş üçün HTTPS istifadə et.

## Docker Compose ilə quraşdırma

Bu variantda Compose `PORT` dəyişənini host portu üçün istifadə edir. Konteyner daxilində API standart `8080` portunda qalır.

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

Cavab `{"ok":true}` olmalıdır. Xəta baş verərsə `docker compose logs --tail 60 game` ilə qeydləri yoxla.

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

## Android ekran testi

1.1.19 versiyası oyun açılarkən cihazın modelinə və ölçülərinə uyğun ekran profilini yoxlayır. `server/config/Screens.json` faylında profilin parametrlərini dəyişəndə onun `revision` nömrəsini də artır. Cihazda həmin profil və versiya artıq varsa, `/api/screen/profile` 204 qaytarır. Digər hallarda yeni paket göndərilir. `/api/health` cavabında `X-Lechek-Launch` başlığı 1 olmalıdır.

1.1.18 versiyasından etibarən hesabına daxil olan oyunçu **Ayarlar → Ekran testi → İcazə ver** seçə bilər. Eyni bölmədə **Dayandır** ilə avtomatik çəkiliş bağlanır. Oyun hər açılışda ən çox dörd döyüş kadrı göndərir. İlkin ölçmə və profil sorğularına şəkil əlavə edilmir.

`POST /api/screen/capture` aktiv oyun sessiyası tələb edir. Proksi 530432 baytadək JSON qəbul etməlidir. API JPEG-i yenidən kodlayır. Serverdə son 200 şəkil üçün yer ayrılır. 7 gündən köhnə kadrlar görünmür və saatlıq təmizləmə zamanı silinir. Şəkillərdə istifadəçi identifikatoru saxlanılmır. İdarəçi üçün şəkil siyahısı və JPEG ünvanları `BALANCE_ADMIN_TOKEN` tələb edir. Yeni açar lazım deyil.

Yeni versiyada `/api/health` cavabında `X-Lechek-Captures` başlığının dəyəri 1 olur. Docker yığımında `sharp` paketinin platformaya uyğun asılılıqları da quraşdırılmalıdır.

HTTPS proksisini yenidən quranda [şəkil göndərişi qaydasını](Release/screen-capture.inc) Nginx-in `server` blokuna bir dəfə əlavə et. Yalnız `location = /api/screen/capture` üçün hədd 530432 baytdır. Digər sorğular üçün 48k həddini saxla. `nginx -t` yoxlamasından sonra konfiqurasiyanı yenidən yüklə.

`node Tests/capture-proxy.mjs https://SERVER` əmri ilə canlı proksini yoxla. SERVER əvəzinə oyun serverinin ünvanını yaz. Sınaq şəkil və açar göndərmir. 530432 baytlıq sorğu API-yə çatıb sessiya olmadığı üçün 401, bir bayt artıq sorğu isə 413 qaytarmalıdır.

## WebGL paketləri və ortaq mod

Lokal sınaqda unpack əməliyyatından sonra `node server/packages.mjs` işlət. Docker bunu avtomatik edir. Brauzer məzmunun SHA-256 dəyəri ilə paketləri tapır və yoxlayır. Saxlama yeri məhduddursa, növbəti açılışda bəzi hissələr yenidən endirilə bilər. Unity kodu və video ayrıca fayllardır.

Ortaq modun sınaq otaqları bir server prosesinin yaddaşında saxlanılır. Yenidən yayım otaqları bağlayır. Sınaq bonusu hesaba yazılmır. İki brauzerlə yoxlamaq üçün lokal sınaq konteynerini 127.0.0.1 ünvanının 18164 portunda işə salıb `node Tests/WebPair.mjs` işlət.
