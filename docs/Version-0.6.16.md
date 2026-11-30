# Privacy Browser 0.6.16

## Kopieren auf Webseiten

Die bisher pauschal verweigerten Website-Berechtigungen verhinderten unter anderem navigator.clipboard.writeText(), wie es Kopierbuttons in ChatGPT, Entwicklerportalen und anderen Webanwendungen einsetzen.

- Erlaubt wird ausschließlich die native Chromium-Berechtigung clipboard-sanitized-write im aktuell fokussierten, ausgewählten HTTPS-Hauptdokument (lokale Loopback-Entwicklungsseiten eingeschlossen).
- Die Freigabe ist auf 2,5 Sekunden nach einem nativen Linksklick bzw. einer geeigneten Tastatureingabe (Enter, Leertaste, Strg/Cmd+C) begrenzt und an Dokument-URL und Navigationsgeneration gebunden. Sie ist keine Erkennung der semantischen Funktion eines Kopierbuttons; innerhalb dieses Fensters kann auch anderes Skript der aktiven Seite eine bereinigte Kopie schreiben.
- Kein neues privilegiertes IPC und keine persistente Website-Berechtigung. Programmgesteuertes Auslesen der Zwischenablage, Unterframes und andere Website-Berechtigungen bleiben gesperrt. Normales Einfügen durch den Benutzer bleibt möglich. Browser-interne und Transport-Sitzungen bleiben unverändert versiegelt.
- Regressionstests für Zeitfenster, Ursprung, Fokus, Navigation und getrennte Leserechte sowie ein nativer Desktop-Test für einen Kopierbutton mit tatsächlicher Prüfung der System-Zwischenablage wurden ergänzt. Der reale ChatGPT-Test und die plattformübergreifende CI müssen noch durchgeführt werden.

Die NSIS-Wiederholungslogik aus 0.6.15 bleibt erhalten. Keine Änderungen am Sammler oder am JSON-Format.

## TMP Scraper: Versandkorrektur vor der Veröffentlichung

Das ursprüngliche Profilgerüst wird beim Sammeln gesichert, solange das Raster erkannt wird. Späteres DOM-Recycling kann diese Kopie nicht mehr entfernen. Ein Größenfehler der aktuellen Seite verwirft die Sammlung nicht; Passwortseiten oder unerlaubte Navigationen bleiben ausgeschlossen. Der Sammler meldet Erfassungs-, Layout-, Archivgrößen- und Transportfehler getrennt, zeigt die Archivgröße und Phase an und bietet nach einem fehlgeschlagenen Upload die erzeugte HTML-Kopie zum lokalen Speichern an. Ein rotes Ausrufezeichen signalisiert Fehler. Die 128-MiB-Grenze und das vorhandene JSON bleiben unverändert. Regressionstests simulieren den Verlust des Profilrasters und HTTP 413. Der echte Instagram- und Server-Test bleibt erforderlich.
