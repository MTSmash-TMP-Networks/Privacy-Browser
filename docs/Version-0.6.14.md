# Privacy Browser 0.6.14

## Native Kontextmenüs

- Rechtsklick auf ein HTTP(S)-Bild: Bild speichern unter, Bild-Adresse kopieren und bei vorhandenen Bilddaten Bild kopieren. Gleichursprüngliche HTTPS-/HTTP-Blob-Quellen sind ebenfalls erlaubt. Der Download verwendet die vorhandene native Download-Verwaltung einschließlich Speicherdialog. Keine Erweiterung der global erlaubten Download-Schemata.
- Rechtsklick auf einen Link: Link in neuem Tab öffnen oder Link-Adresse kopieren.
- Rechtsklick in der Adressleiste und anderen editierbaren Feldern: Rückgängig, Wiederholen, Ausschneiden, Kopieren, Einfügen, Löschen und Alles auswählen entsprechend den nativen Editierflags. Keine Clipboard-Abfrage ohne Benutzeraktion.
- Webseiten-Kontextmenü: lokale MHTML-Datei über Electron savePage; kein Upload. MHTML kann persönliche Seiteninhalte enthalten, entsprechend vertraulich behandeln. Die native Archivierung erfasst nur zu diesem Zeitpunkt verfügbare Ressourcen.

## Sammler und Diagnose

- Nach dem ausdrücklichen Start der Sammlung hält ein begrenzter flüchtiger Index ausschließlich Bild-GET-Request-IDs und Bild-URLs. Wenn die bisherige Page.getResourceContent-Methode fehlschlägt, kann Network.getResponseBody bereits geladene Rasterdaten derselben beobachteten Hauptframe-Ressource liefern. Kein zusätzlicher Abruf, keine Header, Cookies, versteckten JSON-Daten, Unterframe-Sitzungen oder nicht beobachteten Bildinhalte werden exportiert. Die bestehende manuelle Freigabe, Tab-/Navigationsgrenzen und Größenlimits bleiben erhalten.
- Die Offline-Galerie erscheint am Anfang des HTML-Snapshots. Scrollen wird in der Kopie ermöglicht; die Live-Seite wird nicht verändert.
- Nach erfolgreichem manuellem visuellem Versand kann die exakt gesendete HTML-Kopie im Sammler-Menü lokal gespeichert werden, solange derselbe Tab und dieselbe Navigation aktiv sind. Sie wird nur flüchtig gehalten. Wenn die lokale Kopie Bilder enthält, der Server aber nicht, ist die Speicherung bzw. Darstellung im TMP-Indexer zu untersuchen.
- Unveränderte fünf JSON-Felder und 8-MiB-Transportgrenze; keine Garantie auf vollständige Konten, Originalauflösung oder noch nicht geladene Inhalte. Nur öffentliche und zur Archivierung freigegebene Inhalte senden. Der unverschlüsselte HTTP-Empfänger und eine mögliche serverseitige Entfernung von Data-URLs bleiben offene Punkte.
- Referenzen: Electron webContents und Context Menu Dokumentation, SingleFile (eigenständige HTML-Archive), ArchiveWeb.page (ressourcenbasierte Archivierung). Kein fremder Quellcode übernommen.
