# 🚀 Deployment-Anleitung - Verkehrsdashboard

Eine detaillierte Anleitung zum Deployment des Verkehrsdashboards für Feuerwehr Oberndorf.

---

## 📖 Inhalt

- [Voraussetzungen](#voraussetzungen)
- [Deployment-Methoden](#deployment-methoden)
- [Apache Setup](#apache-setup)
- [Nginx Setup](#nginx-setup)
- [Plesk Deployment](#plesk-deployment)
- [HTTPS Konfiguration](#https-konfiguration)
- [CORS Konfiguration](#cors-konfiguration)
- [Performance-Optimierung](#performance-optimierung)
- [Monitoring](#monitoring)
- [Fehlersuche](#fehlersuche)

---

## 🛠️ Voraussetzungen

### Server-Anforderungen

| Komponente | Mindestversion | Empfohlen |
|------------|----------------|-----------|
| PHP | 7.4 | 8.2 |
| Apache | 2.4 | 2.4.54 |
| Nginx | 1.18 | 1.24 |
| OpenSSL | 1.1.1 | 3.0 |

### Browser-Anforderungen

| Browser | Mindestversion | Service Worker | Notifications |
|---------|----------------|----------------|---------------|
| Chrome | 68 | ✅ | ✅ |
| Firefox | 63 | ✅ | ✅ |
| Safari | 11.1 | ✅ | ✅ |
| Edge | 79 | ✅ | ✅ |
| Opera | 55 | ✅ | ✅ |

### Dateien

Alle folgenden Dateien müssen im DocumentRoot liegen:

```
✅ index.html
✅ sw.js (Service Worker)
✅ manifest.json
✅ js/app.js (und alle Module)
✅ proxy.php (Waze API)
✅ tile.php (Karten-Tiles)
✅ assets/ (Icons)
✅ vendor/ (Leaflet, Turf, MarkerCluster)
✅ .htaccess (Cache- und Security-Header, Framing für AMweb)
```

---

## 🚀 Deployment-Methoden

### Methode 1: Manuelles Deployment

```bash
# Repository klonen
git clone https://github.com/sebabahn/verkehr.git
cd verkehr

# Dateien kopieren
scp -r * user@server:/var/www/verkehr/

# Berechtigungen setzen
ssh user@server
sudo chown -R www-data:www-data /var/www/verkehr
sudo chmod -R 755 /var/www/verkehr
```

### Methode 2: Plesk Deployment

1. Repository in Plesk verlinken
2. Deployment-Befehl entfernen:
   ```bash
   npm ci && npm run build
   ```
3. DocumentRoot auf Hauptverzeichnis setzen (nicht `dist/`)
4. Dateien prüfen (siehe oben)

### Methode 3: CI/CD Pipeline

```yaml
# .github/workflows/deploy.yml
name: Deploy Dashboard

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Deploy to Server
        uses: easingthemes/ssh-deploy@v4
        with:
          SSH_SERVER: ${{ secrets.SERVER_HOST }}
          SSH_USER: ${{ secrets.SERVER_USER }}
          SSH_KEY: ${{ secrets.SERVER_SSH_KEY }}
          TARGET: /var/www/verkehr
```

---

## 🌐 Apache Setup

### 1. VirtualHost Konfiguration

```apache
# HTTP (Redirect)
<VirtualHost *:80>
    ServerName verkehr.example.com
    DocumentRoot /var/www/verkehr
    
    # Redirect zu HTTPS
    RewriteEngine On
    RewriteCond %{HTTPS} off
    RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
    
    ErrorLog ${APACHE_LOG_DIR}/verkehr-error.log
    CustomLog ${APACHE_LOG_DIR}/verkehr-access.log combined
</VirtualHost>

# HTTPS (Production)
<VirtualHost *:443>
    ServerName verkehr.example.com
    DocumentRoot /var/www/verkehr
    
    SSLEngine on
    SSLCertificateFile /etc/ssl/certs/example.com.crt
    SSLCertificateKeyFile /etc/ssl/private/example.com.key
    SSLProtocol all -SSLv2 -SSLv3 -TLSv1 -TLSv1.1
    SSLCipherSuite HIGH:!aNULL:!MD5:!3DES
    SSLHonorCipherOrder on
    
    # HSTS
    Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"
    
    <Directory /var/www/verkehr>
        Options Indexes FollowSymLinks
        AllowOverride All
        Require all granted
        
        # Service Worker Scope
        Header set Service-Worker-Allowed "/"
        
        # Cache-Control für statische Assets
        <FilesMatch "\.(js|css|png|jpg|ico|svg|woff|woff2)$">
            <IfModule mod_headers.c>
                Header set Cache-Control "max-age=31536000, public, immutable"
            </IfModule>
        </FilesMatch>
        
        # PHP Files
        <FilesMatch "\.php$">
            SetHandler application/x-httpd-php
        </FilesMatch>
    </Directory>
    
    # Error Logging
    ErrorLog ${APACHE_LOG_DIR}/verkehr-error.log
    CustomLog ${APACHE_LOG_DIR}/verkehr-access.log combined
</VirtualHost>
```

### 2. Module aktivieren

```bash
sudo a2enmod rewrite
sudo a2enmod ssl
sudo a2enmod headers
sudo systemctl restart apache2
```

### 3. Konfiguration aktivieren

```bash
sudo a2ensite verkehr.conf
sudo systemctl reload apache2
```

---

## 🚀 Nginx Setup

### 1. Server Block Konfiguration

```nginx
# HTTP -> HTTPS Redirect
server {
    listen 80;
    server_name verkehr.example.com;
    
    # ACME-Challenge für Let's Encrypt
    location ~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
    
    location / {
        return 301 https://$server_name$request_uri;
    }
}

# HTTPS (Production)
server {
    listen 443 ssl http2;
    server_name verkehr.example.com;
    
    root /var/www/verkehr;
    index index.html;
    
    # SSL Configuration
    ssl_certificate /etc/ssl/certs/example.com.crt;
    ssl_certificate_key /etc/ssl/private/example.com.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;
    
    # HSTS
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    
    # Gzip Compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_proxied any;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml application/json;
    
    # Main Location
    location / {
        try_files $uri $uri/ =404;
    }
    
    # PHP Handler
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
    }
    
    # Proxy Location
    location /proxy.php {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
        
        # FastCGI Cache (optional)
        # fastcgi_cache verkehr_cache;
        # fastcgi_cache_valid 200 1h;
    }
    
    # Tile Proxy
    location /tile.php {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
    }
    
    # Service Worker (no cache)
    location /sw.js {
        add_header Cache-Control "no-cache";
        add_header Service-Worker-Allowed "/";
    }
    
    # Manifest (short cache)
    location /manifest.json {
        add_header Cache-Control "public, max-age=86400";
    }
    
    # Assets (long cache)
    location /assets/ {
        add_header Cache-Control "max-age=31536000, public, immutable";
        try_files $uri $uri/ =404;
    }
    
    # Vendor (long cache)
    location /vendor/ {
        add_header Cache-Control "max-age=31536000, public, immutable";
        try_files $uri $uri/ =404;
    }
    
    # Error Pages
    error_page 404 /404.html;
    error_page 500 502 503 504 /50x.html;
    
    access_log /var/log/nginx/verkehr-access.log;
    error_log /var/log/nginx/verkehr-error.log;
}
```

### 2. Konfiguration aktivieren

```bash
sudo ln -s /etc/nginx/sites-available/verkehr /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## 📋 Plesk Deployment

### 1. Repository verlinken

1. Goto **Websites & Domains** > **Git**
2. **Install Repository**
3. Repository URL: `https://github.com/sebabahn/verkehr.git`
4. Branch: `main`

### 2. Deployment-Befehl anpassen

1. Goto **Websites & Domains** > **Git**
2. Klicken Sie auf **Settings** für das Repository
3. Deployment-Befehl entfernen:
   ```bash
   # Entfernen Sie diesen Befehl:
   npm ci && npm run build
   ```
4. Speichern Sie die Einstellungen

### 3. DocumentRoot setzen

1. Goto **Websites & Domains**
2. Öffnen Sie **Domains**
3. Klicken Sie auf **example.com**
4. Goto **Web Server Settings**
5. Setzen Sie **Document Root** auf:
   ```
   /httpdocs
   ```
   (nicht `/httpdocs/dist/`)

### 4. Dateien prüfen

Stellen Sie sicher, dass folgende Dateien erreichbar sind:

```
https://verkehr.example.com/index.html
https://verkehr.example.com/js/app.js
https://verkehr.example.com/proxy.php
https://verkehr.example.com/sw.js
https://verkehr.example.com/manifest.json
https://verkehr.example.com/assets/
https://verkehr.example.com/vendor/
```

### 5. Berechtigungen prüfen

```bash
# SSH zum Server
ssh user@server

# Berechtigungen setzen
cd /var/www/vhosts/example.com/httpdocs
sudo chown -R psacln:psacln .
sudo chmod -R 750 .
```

---

## 🔐 HTTPS Konfiguration

### Let's Encrypt mit Certbot

```bash
# Installieren
sudo apt update
sudo apt install certbot python3-certbot-apache

# Zertifikat erhalten
sudo certbot --apache -d verkehr.example.com

# Auto-Renew prüfen
sudo systemctl status certbot.timer
```

### Manuelles Zertifikat

```bash
# Zertifikat generieren
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout /etc/ssl/private/verkehr.key \
  -out /etc/ssl/certs/verifikat.crt
```

### HTTPS-Only Konfiguration

```apache
# Apache - Redirect HTTPS
<VirtualHost *:80>
    ServerName verkehr.example.com
    Redirect permanent / https://verkehr.example.com/
</VirtualHost>
```

```nginx
# Nginx - Redirect HTTPS
server {
    listen 80;
    server_name verkehr.example.com;
    return 301 https://$server_name$request_uri;
}
```

---

## 🔀 CORS Konfiguration

### Proxy.php anpassen

```php
// proxy.php
$allowedOrigins = [
    'https://verkehr.example.com',
    'https://www.verkehr.example.com',
    'https://sebabahn.github.io',
    'http://localhost:8080',
    'http://localhost:3000',
];

if (isset($_SERVER['HTTP_ORIGIN']) && in_array($_SERVER['HTTP_ORIGIN'], $allowedOrigins)) {
    header('Access-Control-Allow-Origin: ' . $_SERVER['HTTP_ORIGIN']);
}

header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
```

### Apache CORS

```apache
<IfModule mod_headers.c>
    Header set Access-Control-Allow-Origin "https://verkehr.example.com"
    Header set Access-Control-Allow-Methods "GET, OPTIONS"
    Header set Access-Control-Allow-Headers "Content-Type"
</IfModule>
```

### Nginx CORS

```nginx
location /proxy.php {
    add_header Access-Control-Allow-Origin "https://verkehr.example.com";
    add_header Access-Control-Allow-Methods "GET, OPTIONS";
    add_header Access-Control-Allow-Headers "Content-Type";
}
```

---

## 🚀 Performance-Optimierung

### 1. Caching

#### Apache mod_cache

```apache
<IfModule mod_cache.c>
    CacheLockDir /var/cache/apache
    CacheQuickHandler On
    CacheLock On
    
    <IfModule mod_mem_cache.c>
        CacheMemoryMax 100M
        CacheMemoryMaxLocking On
    </IfModule>
</IfModule>
```

#### Nginx FastCGI Cache

```nginx
fastcgi_cache_path /var/cache/nginx/verkehr levels=1:2 keys_zone=verkehr_cache:10m inactive=1h;

location /proxy.php {
    fastcgi_cache verkehr_cache;
    fastcgi_cache_valid 200 1h;
    fastcgi_cache_methods GET;
    fastcgi_cache_use_stale error timeout updating http_500;
}
```

### 2. Kompression

```nginx
# Nginx Gzip
gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_proxied any;
gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml application/json;
```

### 3. Image Optimization

- **Format:** WebP
- **Qualität:** 80%
- **Responsive:** srcset

### 4. CDN für Assets

```
Cloudflare / CloudFront / Fastly
```

---

## 📊 Monitoring

### 1. Error Logs

#### Apache
```bash
tail -f /var/log/apache2/verkehr-error.log
```

#### Nginx
```bash
tail -f /var/log/nginx/verkehr-error.log
```

### 2. Performance Monitoring

```bash
# Apache
apachectl status

# Nginx
nginx -T | grep upstream
```

### 3. Uptime Monitoring

Tools:
- UptimeRobot
- Pingdom
- StatusCake

---

## 🐛 Fehlersuche

### Problem 1: 404 auf proxy.php

**Lösung:**
```bash
# Apache
sudo a2enmod rewrite
sudo systemctl reload apache2

# Nginx
# FastCGI-Proxy konfigurieren
```

### Problem 2: CORS Error

**Lösung:**
1. `proxy.php` CORS-Header prüfen
2. Domain in `allowedOrigins` hinzufügen
3. Cache leeren

### Problem 3: Service Worker nicht registriert

**Lösung:**
```javascript
// Console
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js')
    .then(reg => console.log('Registered:', reg))
    .catch(err => console.error('Error:', err));
}
```

### Problem 4: HTTPS Mixed Content

**Lösung:**
- Alle URLs auf HTTPS umstellen
- Relative Pfade verwenden
- `Content-Security-Policy` prüfen: `connect-src` muss `'self'` sowie die Overpass-Spiegel des Editors enthalten (`https://overpass.kumi.systems`, `https://overpass-api.de`, `https://overpass.private.coffee`), sonst schlägt der Straßen-Snap-Fallback fehl, wenn `roads.php` keine Wege liefert
- `script-src` ist für Seiten nur `'self'`. Allein die Antwort von `sw.js` muss zusätzlich `https://storage.googleapis.com` erlauben, sonst lädt der Service Worker Workbox nicht und die Registrierung aus `js/sw-register.js` schlägt fehl. `curl -sI https://<domain>/sw.js` muss genau einen `Content-Security-Policy`-Header zeigen

### Problem 5: Seite lädt nicht in Alamos AMweb

AMweb bindet die Verkehrsansicht als iframe ein. `X-Frame-Options: DENY` oder `SAMEORIGIN` verhindert das Laden. Die `.htaccess` setzt deshalb kein `X-Frame-Options` und erlaubt Framing über `frame-ancestors *`.

**Lösung:**
1. Response-Header der Live-Seite prüfen (`X-Frame-Options` darf nicht `DENY`/`SAMEORIGIN` sein)
2. CSP muss `frame-ancestors *` enthalten
3. Nach Header-Änderungen den AMweb-Browser-Cache leeren und das Widget neu laden

---

## Push-Benachrichtigungen (`alert.php`)

1. In `.env` (siehe `.env.example`) setzen: `WAZE_API_URL`, optional `NTFY_SERVER` und
   `NTFY_TOPIC`. `NTFY_TOPIC` ist das eine Topic für alle Verkehrswarnungen. Fehlt der Wert,
   liest `alert.php` noch `NTFY_FALLBACK_TOPIC`; fehlt auch der, gilt
   `feuerwehr-oberndorf-verkehr`. Abonnenten der bisherigen Bereichs-Topics `verkehr-…`
   müssen auf dieses eine Topic wechseln.
2. Optional Web Push: `WEB_PUSH_ENABLED=true` und ein VAPID-Schlüsselpaar setzen.
   Schlüssel erzeugen (Ausgabe nur in die lokale `.env`, nicht committen):

```bash
php -r 'require "lib/webpush.php"; $k = webpushGenerateVapidKeys(); echo "VAPID_PUBLIC_KEY={$k["publicKey"]}\nVAPID_PRIVATE_KEY={$k["privateKey"]}\n";'
```

   `VAPID_SUBJECT` als `mailto:`- oder `https:`-Kontakt setzen. Fehlen die Schlüssel oder ist
   `WEB_PUSH_ENABLED` aus, überspringt `alert.php` Web Push und sendet weiter per ntfy.
   Pro Bereich steuern `notifications.webPush` in `config/areas.json` (`accidents`,
   `hazards`, `reports`, `jams`), ob ein bereits freigegebenes Ereignis zusätzlich per
   Web Push geht. Pflege nur per Git. Nach Deploy und dem nächsten Cron-Lauf wirken
   die Schalter. Fehlende Schalter gelten als an. ntfy bleibt davon unberührt.
   Subscriptions liegen standardmäßig unter
   `sys_get_temp_dir()/verkehr_webpush_subscriptions.json`. Für einen persistenten Ort
   `WEB_PUSH_SUBSCRIPTIONS_FILE` auf eine Datei **außerhalb** des Webroots setzen.
   Die Datei wird mit Rechten `0660` geschrieben. Das Verzeichnis muss für PHP beschreibbar
   sein, damit neue Anmeldungen gespeichert werden; Lesen einer vorhandenen Liste braucht
   das nicht.
   Nach einem Wechsel der VAPID-Schlüssel müssen angemeldete Geräte Web Push erneut aktivieren.
   Es werden höchstens 200 Subscriptions gespeichert; weitere Anmeldungen werden abgelehnt.
   POST an `push-subscribe.php` verlangt `Origin` oder `Referer` vom eigenen Host.
3. CLI testen: `php alert.php` (beendet mit Exit-Code 0; ohne `WAZE_API_URL` Exit 1).
4. Cron (typisch Shared Hosting, 1-Minuten-Takt):

```cron
* * * * * cd /pfad/zum/verkehr && /usr/bin/php alert.php >> /var/log/verkehr-alert.log 2>&1
```

`alert.php` darf **nicht** öffentlich per HTTP erreichbar sein (liefert sonst 403).

5. Bereits gemeldete Alarm-IDs werden unter
   `sys_get_temp_dir()/verkehr_alert_seen_ids.json` gespeichert (analog zum Rate-Limiting),
   nicht im Webroot. Der Pfad liegt serverabhängig z. B. unter `/tmp/…`.
6. `test-alarm.php` muss per HTTP erreichbar sein. Der Testalarm-Button sendet `POST` und
   löst darüber die ntfy-Nachricht aus. Topic und Server kommen aus denselben Variablen wie
   bei `alert.php`. Zusätzlich in `.env` setzen: `TEST_ALARM_SECRET` mit einem Zufallswert
   von mindestens 16 Zeichen, zum Beispiel `openssl rand -hex 24`. Ohne diesen Wert sendet
   der Testalarm kein ntfy. Den Wert nicht committen und nicht in den Client schreiben.
   Beim ersten Testalarm fragt das Dashboard nach dem Schlüssel und speichert ihn nur lokal
   auf dem Gerät. Origin-Prüfung und Rate-Limit bleiben zusätzlich aktiv.
   Ist Web Push mit `WEB_PUSH_ENABLED=true` und gültigen VAPID-Schlüsseln eingerichtet,
   sendet derselbe erfolgreiche Testalarm zusätzlich an alle gespeicherten PWA-Subscriptions.
   Fehlt diese Konfiguration, bleibt der ntfy-Testalarm erfolgreich.
   Der Testalarm bleibt unabhängig von den Bereichsschaltern `notifications.webPush`.
   Jedes Gerät muss Web Push einmal aktivieren. Danach meldet die PWA die vorhandene
   Subscription beim Öffnen erneut an. `WEB_PUSH_SUBSCRIPTIONS_FILE` sollte auf eine
   persistente Datei außerhalb des Webroots zeigen, damit die Liste einen Neustart überlebt.

Web Push braucht HTTPS (localhost ausgenommen) und einen registrierten Service Worker.
`push-subscribe.php` muss per HTTP erreichbar sein; `alert.php` bleibt CLI-only.

---

## Webserver-Konfiguration

### Apache

Die `.htaccess` blockiert HTTP-Zugriff auf `alert.php`:

```apache
<Files "alert.php">
  Order allow,deny
  Deny from all
</Files>
```

Zusätzlich prüft jedes `lib/*.php` per SAPI-Guard, dass es nur per CLI aufgerufen wird.

### Nginx

```nginx
location = /alert.php {
  deny all;
}

location /lib/ {
  deny all;
}
```

Alternativ kann `lib/` in den Webroot verschoben werden oder via `root`-Direktive
auf ein Verzeichnis außerhalb des Webroots gezeigt werden.

---

## 📚 Referenzen

- [Apache HTTPD Documentation](https://httpd.apache.org/docs/)
- [Nginx Documentation](https://nginx.org/en/docs/)
- [Plesk Documentation](https://docs.plesk.com/)
- [Let's Encrypt](https://letsencrypt.org/docs/)
- [MDN Web Docs](https://developer.mozilla.org/)

---

**Version**: 1.3.0  
**Letzte Aktualisierung**: 2024-11-15