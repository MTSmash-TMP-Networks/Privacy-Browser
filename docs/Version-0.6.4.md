# Privacy Browser 0.6.4

## Datei-Download-Manager

Der Downloadpfeil, Extras → Downloads oder Strg/Cmd+J öffnet die gemeinsame Ansicht für normale Dateien und Video-Aufträge. Dateiname, Host, empfangene/gesamte Bytes, Geschwindigkeit und Fortschritt werden angezeigt. Aktive Dateien können pausiert, bei nativer Unterstützung fortgesetzt oder abgebrochen werden. Gespeicherte Dateien lassen sich im Dateimanager anzeigen. Entfernen und Leeren löschen ausschließlich die Listeneinträge. Ein nativer Speicherdialog bleibt verpflichtend; Downloads werden nie automatisch ausgeführt. Die Liste ist sitzungsgebunden und nicht persistent. Beim Identitätswechsel werden laufende Transfers abgebrochen; bereits gespeicherte Dateien bleiben erhalten. Fortsetzung über Browserneustarts hinweg wird nicht angeboten.

## Browserkennung und CHIP

Chromium meldet seine tatsächliche Engine-Version und Plattform ohne den zusätzlichen PrivacyBrowser-, Privacy-Browser- oder Electron-Produktnamen. Cookies, Anmeldedaten, signierte URLs und Serverantworten werden nicht frei erfunden. Bestehende Schutzmodi und Fingerprint-Reduktion bleiben aktiv. Die Kennung allein verhindert keine Wiedererkennung oder IP-basierte Zuordnung.

Bei ausgewogener Konfiguration wird die bekannte GET-Hauptnavigation https://x.chip.de/intern/dl/ mit genau einem eindeutig validierten, eingebetteten signierten HTTPS-Ziel www.chip.de/downloads/getfile/... direkt zu diesem Ziel umgeleitet. Beide Hosts werden zuvor gegen die Regeln geprüft. Kein generisches Redirect-Unwrapping und keine Ausnahme bei striktem/isoliertem Modus. Der eingebettete Link wird unverändert verwendet; abgelaufene Links werden nicht erneuert. Nicht passende Links durchlaufen den bisherigen Weg. Eine lokale Diagnose zeigt Schutzregel und/oder Chromium-Fehlercode ohne URL-Parameter.

Unit-Tests und ein zusätzlicher lokaler HTTP-End-to-End-Test prüfen Filterbedingungen, Browserkennung, echte Mehrfachweiterleitung, Download-Datei, UI sowie Sitzungsbereinigung. Ein aktueller Live-Test der CHIP-Webseite ist erforderlich; der spezifische Anbieter kann seine Downloadlogik ändern. Keine Änderung am Signaturverfahren oder an Profilpfaden.
