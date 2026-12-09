# Privacy Browser 0.6.38 (Entwicklung)

## Visueller Offline-Betrachter für TMP Networks Search

Suchergebnisse mit gespeicherten HTML-Archiven bieten zusätzlich zu Offline-Text und HTML-Export die Aktion **Offline-Webseite öffnen**. Bild-, Video- und Linktreffer können die archivierte Quellseite direkt anzeigen. Das gespeicherte HTML wird aus dem bestehenden komprimierten lokalen Archiv im Worker gelesen, ohne den Server zu kontaktieren, und in einem separaten, lokalen Browserfenster gerendert. Keine Migration der bisherigen Suchdatenbank nötig.

Visuelle Erfassungen zeigen das bereits eingefrorene Layout, gespeicherte CSS-Regeln und eingebettete Bilddaten. Kompakte Erfassungen und ältere unvollständige Archive werden ebenfalls angezeigt, können aber fehlende Layout-/Bilddaten nicht nachträglich rekonstruieren. Dafür die Webseite über **Seite lokal indexieren** bzw. **Sammlung lokal indexieren** erneut visuell erfassen. Der bisherige kompakte Automodus bleibt unverändert. Kein Live-Video, keine interaktiven Seitenskripte oder Formularfunktionen im Offline-Modus.

## Isolation

Das Offline-Fenster verwendet ein eigenes flüchtiges Chromium-Session-Partition und das interne Protokoll `privacy-archive`. Nur der aktuell ausgewählte Archivinhalt wird über eine zufällige interne URL bereitgestellt; keine Dateien werden im vertrauenswürdigen UI-Protokoll bereitgestellt. Kein Preload, keine Node-Integration, JavaScript aus, Sandbox und Kontextisolation an, CSP als HTTP-ähnlicher Response-Header (Sandbox, lokale eingebettete Rasterbilder/Fonts, Inline-CSS, sonst keine Ressourcen). WebRequest blockiert sämtliche externen und sonstigen internen Ziele; Navigation, Popups, Downloads und Berechtigungen bleiben gesperrt. Beim Schließen wird die aktive HTML-Referenz verworfen; Identitätswechsel und Browserende schließen den Viewer ebenfalls. Such- und Freigabeindex bleiben unverändert, insbesondere werden private HTML-Archive nicht über den LAN-/HTTP-Dienst veröffentlicht.

## Prüfung

Neue Policy-Tests und native Electron-Regressionstests für visuelle lokale Erfassung ohne Serverübertragung, Archivwiederöffnung, gerenderte CSS-Farbe und eingebettete Bildabmessungen, gesperrte externe Anfragen und Skriptausführung sowie die eingeschränkte Such-IPC. Native Plattformprüfung und optische Kontrolle stehen noch aus.
