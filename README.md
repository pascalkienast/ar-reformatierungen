# Reformatierungen — WebAR

> Eine markerbasierte WebAR-Experience für ein medienwissenschaftliches Seminar
> („Bildschirmanordnungen / Verortungen", Europäische Medienwissenschaft, Uni Potsdam).

**These:** Das dokumentarische (politische) Bild wird heute von vornherein *für* das
mobile Display **formatiert** — nicht nur darauf rezipiert. Weil Formatieren
sinnstiftet (Müller, *Formatieren*), verändert sich mit dem Format die Aussage.

Die App macht das begehbar: Über einem gedruckten Marker schwebt ein Pressefoto und
**reformatiert** sich Schritt für Schritt durch die Display-Formate —
**Zeitung → Laptop → Story → Feed → Push** — während der Interface-Anteil wächst und
das Bild schrumpft. Im Vergleich:

- **2026 — gebaut fürs Display:** Merz überreicht Trump beim G7-Gipfel ein Trikot mit
  der „47" (in einer Sekunde lesbar, Clip-Geste, Scroll-Stopper).
- **1936 — gebaut fürs Großformat:** Dorothea Lange, *Migrant Mother* (Detail,
  langsames Schauen — zerfällt als Thumbnail/Push).

## Tech

- **MindAR 1.2.5** (Image-Tracking) auf **three.js 0.160** — läuft auf iOS Safari +
  Android Chrome **ohne App**. ⚠️ three NICHT auf ≥0.161 heben (MindAR braucht
  `sRGBEncoding`).
- **Prozeduraler Canvas2D-Compositor** (`js/renderers.js`): Geräte-Bezel + Foto +
  Kontext-Overlay (Zeitung/Story/Feed/Push) werden komplett im Code gezeichnet —
  keine Binär-Assets außer den Fotos und dem Marker.
- Kein Build-Step, reine ES-Module.

## Struktur

```
index.html        Einstieg, Auswahl, importmap (three + MindAR)
styles.css        Mobile-first UI + AR-HUD
js/data.js        Fotos, Geräte, Kontexte, JOURNEY (Reformatierungs-Reihenfolge)
js/renderers.js   Canvas2D-Compositor (Bezels, Zeitungsseite, Overlays)
js/ar.js          MindARThree-Engine, Billboard-Schweben, Tap-State-Machine
js/ui.js          Auswahlscreen, Foto laden (Fokuspunkt + Chrome-Texte), HUD
targets.mind      kompilierter Marker (MindAR)
marker-print.png  zu druckender Marker (matt, A4)
DEPLOY.md         Runbook (HTTPS-Hosting, MIME-Typen, Fallback)
```

## Lokal/Deploy starten

Kamera braucht **HTTPS** (oder `localhost`). Statisch hosten, z. B.:

```bash
# lokal:
python3 -m http.server 8000      # dann http://localhost:8000 (Desktop) ...
# fürs Handy: über HTTPS ausliefern (nginx/caddy + Zertifikat), siehe DEPLOY.md
```

Marker (`marker-print.png`) **matt** auf A4 drucken, flach + gut beleuchtet hinlegen,
in der App „AR starten", Kamera auf den Marker richten, antippen zum Reformatieren.

## Fotos & Urheberrecht

Aus urheberrechtlichen Gründen enthält dieses öffentliche Repo **nur das gemeinfreie
Bild** *Migrant Mother* (Dorothea Lange, 1936, Library of Congress, Public Domain).

Das moderne Pressefoto (`assets/photos/merz-trump-g7.webp`) ist **nicht enthalten** —
lege ein eigenes Bild unter diesem Pfad ab oder passe `js/data.js` an. Fehlende Bilder
fängt der Renderer mit einem „Bild fehlt"-Platzhalter ab (kein Absturz).

## Theorie (Seminar-Kontext)

Müller, *Formatieren* (Format als Lebensbedingung; „wer formatiert, der manipuliert";
„Medienwandel ist immer auch ein Formatwandel") · Monteiro, *The Screen Media Reader*
(2017, frames within frames) · Engberg/Bolter, *Aesthetics of reality media* (2020) ·
Frizzera, *Mobile Media as New Forms of Spatialization* (2015) · Gould (2014) ·
Heemsbergen et al. (2021).

## Lizenz

Code: MIT (siehe `LICENSE`). *Migrant Mother*: gemeinfrei.
