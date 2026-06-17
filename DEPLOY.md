# DEPLOY.md — WebAR "Schrumpf-Reise" (Verortungen / Mobile Displays)

Deployment- und Run-Day-Runbook für die WebAR-Experience auf **https://ar.paskie.me**.
Ziel: läuft morgen live im Testat auf einem **iPhone 15 Pro (iOS Safari)** ohne App-Installation.
Robustheit vor Cleverness. Diese Datei dokumentiert die Schritte ausserhalb des App-Codes.

---

## 0. File-Layout (was wohin gehört)

Alle Dateien liegen **flach** im Web-Root (oder einem statischen Unterordner), `targets.mind`
**direkt neben** `index.html`:

```
/var/www/ar.paskie.me/
├── index.html
├── styles.css
├── targets.mind            ← kompilierter Marker (NICHT umbenennen)
├── js/
│   ├── data.js
│   ├── renderers.js
│   ├── ar.js
│   └── ui.js
└── assets/
    └── photos/
        ├── merz-trump-g7.webp   (Hero, Index 0)
        ├── g7-1.jpg
        ├── g7-2.jpg
        ├── press-1.jpg
        └── press-2.jpg
```

Pflicht-Invarianten:
- `targets.mind` heisst **exakt** so und liegt neben `index.html` (ar.js lädt `imageTargetSrc: 'targets.mind'` relativ).
- Die Fotopfade in `js/data.js` sind relativ zu `index.html` (`assets/photos/...`). Fehlt eine Datei,
  zeigt der Renderer den Platzhalter "Bild fehlt" — die App **bricht nicht ab**.
- Library-Versionen sind über die Importmap in `index.html` gepinnt: **three@0.160.0** + **mind-ar@1.2.5**.
  three-Version NICHT ändern (siehe §7).

---

## 1. Marker + `targets.mind`

Der Marker ist der physische Anker im Raum. Über ihm schwebt das prozedural gerenderte Composite.
Ein **generischer** Marker ist hier didaktisch gewollt: Der Ort ist nur Anker, der Display-Inhalt
ist austauschbar (Verortung des Digitalen, §6).

### 1.1 EMPFOHLENER DEFAULT (known-good, für morgen verwenden)

Nutze das **offizielle MindAR Card-Example** — es ist auf maximale Tracking-Robustheit getestet und
die zugehörige `card.mind` ist garantiert mit 1.2.5 kompatibel:

- Marker-Bild:  `https://cdn.jsdelivr.net/gh/hiukim/mind-ar-js@1.2.5/examples/image-tracking/assets/card-example/card.png`
- Kompilierte Target-Datei: `https://cdn.jsdelivr.net/gh/hiukim/mind-ar-js@1.2.5/examples/image-tracking/assets/card-example/card.mind`

Schritte (auf dem VPS, im Web-Root):

```bash
cd /var/www/ar.paskie.me

# Kompiliertes Target holen und KORREKT BENENNEN (targets.mind!):
curl -L -o targets.mind \
  "https://cdn.jsdelivr.net/gh/hiukim/mind-ar-js@1.2.5/examples/image-tracking/assets/card-example/card.mind"

# Marker-Bild zum Drucken herunterladen:
curl -L -o marker-print.png \
  "https://cdn.jsdelivr.net/gh/hiukim/mind-ar-js@1.2.5/examples/image-tracking/assets/card-example/card.png"
```

> Wichtig: `targets.mind` MUSS die `.mind`-Datei sein, nicht das PNG. Verifiziere unten in §1.3.

**Drucken:**
- `marker-print.png` auf **A4, matt** (nicht glänzend — Reflexe killen das Tracking).
- Vollflächig / formatfüllend, hoher Kontrast, NICHT verkleinert mit grossem weissem Rand.
- Flach auf einen Tisch legen, leichte Gewichte an die Ecken (kein Wellen/Knicken).
- **Gleichmässiges, helles Licht**, keine harten Schlagschatten, kein direkter Spot.

### 1.2 OPTIONAL: eigener Marker (z. B. ein motivisch passendes Bild)

Nur wenn Zeit übrig ist — der Default ist sicherer.

1. Bild wählen: **feature-reich**, viele eindeutige Ecken/Kanten, hoher Kontrast,
   kein wiederholendes Muster, kein grosser einfarbiger Bereich. Querformat ~1:1.4 funktioniert gut.
2. Online-Compiler öffnen: **https://hiukim.github.io/mind-ar-js-doc/tools/compile**
3. Bild hochladen → "Start" → kompilieren → **`targets.mind` herunterladen** (Button "Download").
4. Datei in den Web-Root legen (neben `index.html`), exakt `targets.mind` benannt, alte Datei ersetzen.
5. Dasselbe Bild matt auf A4 drucken (siehe §1.1) — Druck und `.mind` MÜSSEN das gleiche Bild sein.

> Multi-Target ist hier nicht nötig: ar.js nutzt nur `addAnchor(0)` (erster Target im File).

### 1.3 Verifikation der Marker-Datei

```bash
cd /var/www/ar.paskie.me
ls -l targets.mind                 # > 0 Bytes, plausibel (~10–100 KB+)
file targets.mind                  # "data" / binär — KEIN PNG/JPEG/HTML!
head -c 16 targets.mind | xxd      # darf NICHT mit 89504e47 (PNG) oder ffd8 (JPEG) beginnen
```
Beginnt die Datei mit PNG/JPEG-Magic-Bytes, wurde versehentlich das Bild gespeichert → erneut
die `.mind`-URL ziehen.

---

## 2. nginx Static-Site + certbot TLS für ar.paskie.me

Kamera-Zugriff (`getUserMedia`) erfordert zwingend **HTTPS** (Ausnahme nur `localhost`).

### 2.1 DNS

`ar.paskie.me` → A-Record auf die VPS-IP. Prüfen:
```bash
dig +short ar.paskie.me
```

### 2.2 nginx-Server-Block

`/etc/nginx/sites-available/ar.paskie.me`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name ar.paskie.me;

    root /var/www/ar.paskie.me;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    # Korrekte MIME-Types für unsere Asset-Typen.
    # .mind (MindAR binary) und .webp sind nicht überall default registriert.
    location ~* \.mind$ {
        default_type application/octet-stream;
        add_header Cache-Control "no-cache";   # während Tests immer frisch
    }
    location ~* \.webp$ { types { image/webp webp; } default_type image/webp; }
    location ~* \.js$   { types { text/javascript js; } default_type text/javascript; }

    # Kamera explizit erlauben
    add_header Permissions-Policy "camera=(self)";
}
```

Aktivieren + testen:
```bash
sudo ln -sf /etc/nginx/sites-available/ar.paskie.me /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

> MIME-Hinweis: Falls `targets.mind` mit Content-Type `text/html` ausgeliefert würde, schlägt das
> Laden fehl. Der `location ~* \.mind$`-Block erzwingt `application/octet-stream`. Verifiziere:
> ```bash
> curl -sI https://ar.paskie.me/targets.mind | grep -i content-type
> # erwartet: application/octet-stream
> curl -sI https://ar.paskie.me/assets/photos/merz-trump-g7.webp | grep -i content-type
> # erwartet: image/webp
> ```

### 2.3 TLS mit certbot

```bash
sudo apt-get update && sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d ar.paskie.me --redirect --agree-tos -m tlog_session_telegram@proton.me --no-eff-email
sudo nginx -t && sudo systemctl reload nginx
```
`--redirect` erzwingt HTTP→HTTPS. Auto-Renewal prüfen:
```bash
sudo certbot renew --dry-run
```

### 2.4 Deploy der App-Dateien

```bash
sudo mkdir -p /var/www/ar.paskie.me
# vom Build-Verzeichnis aus (lokal):
rsync -av --delete ./ user@vps:/var/www/ar.paskie.me/ \
  --include='index.html' --include='styles.css' --include='targets.mind' \
  --include='js/***' --include='assets/***' --exclude='*'
# Rechte:
sudo chown -R www-data:www-data /var/www/ar.paskie.me
```
Smoke-Test:
```bash
curl -sI https://ar.paskie.me/ | head -n1            # HTTP/2 200
curl -s  https://ar.paskie.me/ | grep -o 'js/ui.js'  # Entry-Script vorhanden
```

### 2.5 Optional: lokales Bundling der Libraries (Offline-Härtung)

Falls das Venue-WLAN unzuverlässig ist, die drei CDN-Dateien lokal ablegen und die 3 URLs in der
Importmap in `index.html` durch relative Pfade ersetzen — **gleiche Versionen**:

```bash
cd /var/www/ar.paskie.me && mkdir -p vendor vendor/three-addons
curl -L -o vendor/three.module.js \
  "https://unpkg.com/three@0.160.0/build/three.module.js"
curl -L -o vendor/mindar-image-three.prod.js \
  "https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-three.prod.js"
```
Importmap-Anpassung (nur dann):
```json
{
  "imports": {
    "three": "./vendor/three.module.js",
    "three/addons/": "./vendor/three-addons/",
    "mindar-image-three": "./vendor/mindar-image-three.prod.js"
  }
}
```
> Wir verwenden keine `three/addons/` — der Eintrag muss nur syntaktisch existieren. Beim lokalen
> Bundling reicht ein leerer Ordner `vendor/three-addons/`. Default bleibt CDN (WLAN ist laut Brief okay).

---

## 3. QR-Code-Generierung

Der QR zeigt auf die Root-URL — Publikum scannt, Safari öffnet die Experience.

```bash
# Variante A: lokal
qrencode -o ar-qr.png -s 12 -m 2 "https://ar.paskie.me"

# Variante B: ohne Installation (Browser/Service)
# https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=https%3A%2F%2Far.paskie.me
```
- QR gross drucken (mind. 8×8 cm), matt, neben dem Marker platzieren.
- Vor dem Testat mit dem **echten Testgerät** scannen: öffnet `https://ar.paskie.me` ohne Tippfehler?
- Tipp: URL zusätzlich gross unter den QR drucken (Fallback bei schlechtem Scan).

---

## 4. PFLICHT: Fallback-Screen-Recording

**Nicht optional.** Wenn morgen Kamera/Licht/WLAN/Tracking streikt, muss eine saubere Aufnahme den
Live-Run ersetzen können. Vor dem Testat aufnehmen.

iOS-Bildschirmaufnahme (iPhone 15 Pro):
1. Einstellungen → Kontrollzentrum → "Bildschirmaufnahme" hinzufügen.
2. Kontrollzentrum → Aufnahme starten → App öffnen → vollständigen Durchlauf zeigen.
3. **Inhalt der Aufnahme (kompletter Run):**
   - Selection-Screen: Foto wählen (Hero Merz/Trump), Modus **Schrumpf-Reise**.
   - Kamera auf Marker richten → Tracking fasst → grosses Poster-Composite schwebt.
   - **5 Stages** durch alle Stufen tippen: Poster→Laptop→Tablet(Story)→Phone(Feed)→Watch(Push).
     HUD zeigt Stage-Counter `1 / 5 … 5 / 5` und Hint "Ende der Reise".
   - Um den Marker herumgehen (Verortung sichtbar machen, Körper als Eingabemedium).
   - Exit → zurück zum Selection-Screen.
   - Modus **Explorer**: Gerät + Kontext frei kombinieren, einen optionalen Upload zeigen.
4. Aufnahme stoppen, in Fotos sichern, **zusätzlich** auf ein zweites Gerät / in die Cloud kopieren.
5. Datei beim Vortrag offline griffbereit haben (lokal auf dem Laptop, nicht nur Stream).

---

## 5. iOS-Safari On-Device Test-Checkliste (iPhone 15 Pro)

Am Vorabend UND kurz vor dem Testat durchgehen. Reihenfolge = Abbruch bei erstem Fehler beheben.

- [ ] **HTTPS**: `https://ar.paskie.me` lädt, Schloss-Symbol, keine Zertifikatswarnung.
- [ ] **Entry**: Selection-Screen erscheint, `#photo-picker` zeigt 5 Fotos, Hero `merz-trump` vorausgewählt (`.is-selected`).
- [ ] **Foto-Credits** stehen unter den Buttons (Label + credit).
- [ ] **Kamera-Permission**: Start drücken → Safari fragt Kamera-Zugriff → "Erlauben". (Bei Block:
      Einstellungen → Safari → Kamera → "Fragen"/"Erlauben"; Seite neu laden.)
- [ ] **Kamerabild** füllt den Screen (`object-fit:cover`), kein verzerrtes/abgeschnittenes Video.
- [ ] **Orientierung**: Hochformat. Auto-Lock während Demo aus (Einstellungen → Anzeige & Helligkeit →
      Automatische Sperre → Nie).
- [ ] **Tracking**: Kamera auf gedruckten Marker → HUD-Hint "Kamera auf den Marker richten" verschwindet,
      Composite erscheint und schwebt (Idle-Bob) stabil über dem Marker.
- [ ] **Schrumpf-Reise Taps**: Tap auf die Bildmitte (über dem Marker) advanced je eine Stage; Bild
      wird kleiner, Interface-Anteil wächst; bei Stage 5 bleibt es stehen (kein Loop), Hint "Ende der Reise".
      (Tap muss die Bildmitte treffen — HUD-Leiste/Buttons liegen am Rand und blockieren die Mitte nicht.)
- [ ] **Exit/Restart**: `#exit-btn` ("Beenden") → zurück zum Selection-Screen; erneuter Start funktioniert
      (idempotenter Restart).
- [ ] **Explorer**: Gerät- und Kontext-Picker im HUD ändern das Composite live (`setComposite`).
- [ ] **Upload-Pfad**: eigenes Foto wählen → wird als Composite gerendert; bei Lade-Fehler erscheint
      Platzhalter "Bild fehlt" statt Crash.
- [ ] **Helligkeit**: Raum hell, Marker gleichmässig beleuchtet, keine Reflexe auf dem matten Druck.
- [ ] **Performance**: flüssige ~30fps, kein Überhitzen; ggf. Helligkeit/andere Apps reduzieren.
- [ ] **Fallback-Recording** liegt offline bereit (§4).

Schnell-Troubleshooting:
- Kein Kamerabild → HTTPS? Permission? Andere App nutzt Kamera? Safari-Tab neu laden.
- Tracking fasst nicht → Licht/Reflexe, Abstand 20–40 cm, Marker plan, gehört `targets.mind` zum gedruckten Bild?
- Weisser Screen / Console-Fehler → Importmap-Versionen (three@0.160.0!) prüfen, MIME von `.mind`/`.js` (§2.2).
- "Bild fehlt"-Platzhalter überall → Fotopfade/`assets/photos/` Deploy prüfen.

---

## 6. Theorie → Feature (Mapping für die Moderation)

Die App macht die **These physisch erfahrbar**: Das dokumentarisch-politische Pressebild wird heute
*für* das mobile Display **produziert**, nicht nur darauf empfangen.

| Theorie-Anker | Feature im Tool |
|---|---|
| **Monteiro — "frames within frames" / Bildschirm-Logik** | Das prozedurale Composite legt Rahmen in Rahmen: Geräte-Bezel (Poster/Laptop/Tablet/Phone/Watch) + Interface-Chrome (Story-Balken, Feed-Karte, Push-Notification) **um** dasselbe Pressebild. Sichtbar gemachte Schachtelung von Frames. |
| **Verortungen (Wochenthema) / Frizzera — mobile Medien als Spatialisierung** | Das Composite ist über einen gedruckten Marker **im Raum verankert** (`addAnchor(0)`). Der Körper umkreist es, tritt näher heran — der Körper wird zum Eingabemedium, das Digitale ist *verortet*. Der generische Marker zeigt: der Ort ist nur Anker, der Inhalt austauschbar. |
| **Bolter/Engberg — aesthetics of reality media** | Die Geräte-Skins werden **prozedural** (Canvas2D) gezeichnet und als Textur in die reale Kameraszene komponiert — Realität und mediale Oberfläche verschmelzen statt nur überlagert zu sein. |
| **Performativität — "produced FOR the mobile display"** | Die **Schrumpf-Reise** (5 Taps: Poster→Laptop→Tablet/Story→Phone/Feed→Watch/Push) *vollzieht* die These: mit jedem Tap schrumpft das Bild, der Interface-Anteil wächst — die Produktion fürs kleine mobile Display wird Schritt für Schritt aufgeführt. |

Die zwei Achsen als Werkzeug: **Geräte-Achse** (gross→klein) und **Kontext-Achse**
(viel Bild→viel Interface). Schrumpf-Reise = geführte Diagonale durch beide; Explorer = freie Kombination
fürs Publikum.

---

## 7. three.js-Versionshinweis (NICHT ändern)

Gepinnt ist **three@0.160.0** zusammen mit **mind-ar@1.2.5** — das offiziell dokumentierte, getestete
Paaring jedes MindAR-1.2.5-three.js-Beispiels. mind-ar@1.2.5 deklariert three als `peerDependency >=0.136.0`
und behandelt three als **external** (nicht gebundlet); seit v1.2.0 richtet es sich an three r137+ ES-Module.
Die App nutzt nur `PlaneGeometry`, `MeshBasicMaterial`, `CanvasTexture`, `Clock`, `Mesh` — API
identisch r136..r160 → 0.160.0 ist feature-risikofrei und maximal robust.

> r136 ist nur der Peer-**Floor** und wird von KEINEM offiziellen Beispiel verwendet — **NICHT** auf r136
> wechseln. Eine Versionsabweichung three↔MindAR ist die häufigste Bruchstelle. Importmap-URLs in
> `index.html` unverändert lassen.
