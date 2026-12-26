<div align="center">
  <img src="core/assets/logo.png" alt="SchöneBar Logo" width="84" />
  <h1>SchöneBar</h1>
  <p><strong>Die schlanke, modulare Windows-Seitenleiste im dunklen Glassmorphism-Design.</strong></p>
</div>

---

## Was ist SchöneBar?

**SchöneBar** ist eine unauffällige Seitenleiste für Windows, die am rechten (oder linken) Bildschirmrand wartet und erst ausfährt, wenn du sie mit der Maus berührst. Im Standard-Betrieb arbeitet sie **komplett eigenständig (standalone)** – ohne Hintergrundverbindungen.

Über den eingebauten **Modul-Store** in den Einstellungen kannst du bei Bedarf offizielle **SchöneBar Erweiterungs-Module** direkt von GitHub nachladen.

---

## Installation (Windows `.exe`)

1. Öffne rechts auf dieser Seite den Bereich **Releases** und lade die neueste **`SchöneBar Setup x.x.x.exe`** herunter.
2. Starte die `.exe`-Datei und folge dem normalen Windows-Installationsassistenten.
3. Nach dem Start findest du das **SchöneBar-Symbol** unten rechts in der Windows-Symbolleiste (Tray):
   - **Einfacher Klick:** Seitenleiste ein-/ausblenden
   - **Doppelklick (oder Rechtsklick → Einstellungen):** Einstellungs-Zentrale öffnen

---

## Funktionen im Überblick

### Teil A: Generelle SchöneBar (Core-Produkt)
* **Eigenständige Schnellstart-Leiste:** Füge über **`+`** (oder komfortabel in den Einstellungen) **Dateien**, **Windows-Ordner**, **Links/URLs**, **Lesezeichen-Gruppen** und **Trennlinien** hinzu.
* **Neu anordnen:** Sortiere alle Einträge in *Einstellungen → Seitenleiste* per **Drag & Drop** oder Pfeil-Buttons.
* **Sanftes Aus- & Einfahren:** Wähle Bildschirmseite (Links/Rechts), Breite (`72–120 px`), Glas-Deckkraft (`#006666`), Verzögerungen sowie **Windows-Autostart**.
* **Modul-Store:** Im Reiter **Module** siehst du alle **installierten** und alle **auf GitHub verfügbaren Module** und kannst sie mit einem Klick installieren, aktualisieren oder entfernen.

### Teil B: SchöneBar Erweiterungs-Module
Erweiterungs-Module sind optionale Zusatzfunktionen, die nicht im Grundprogramm enthalten sind:
* **[Web-Kommentare & Browser-Bridge](modules-catalog/kommentar-browser-modul/README.md):** Markiere Elemente auf beliebigen Webseiten, speichere Kommentare lokal nach **Arbeit** & **Privat** getrennt und schalte die Browser-Ansicht per DevTools-Protokoll zwischen Desktop, Tablet und Mobil um.

---

## Projektstruktur

```text
SchoeneBar/
├── core/                  # Windows-Hauptanwendung (Electron + NSIS-Installer)
├── registry/              # Zentraler GitHub-Katalog (modules.json)
├── modules-catalog/       # Offizielle SchöneBar Erweiterungs-Module
└── .github/workflows/     # Automatischer Windows-Installer-Build bei Releases
```

---

## Versionen & Updates

SchöneBar nutzt das Standard-Schema **`vHAUPT.NEBEN.BUGFIX`** (z. B. `v1.0.0`).
In **Einstellungen → Allgemein** kannst du jederzeit prüfen, ob auf GitHub eine neuere Version verfügbar ist.
