# Architektur und Roadmap · 0.5.1

## Vertrauensgrenzen

| Komponente | Aufgabe und Grenze |
| --- | --- |
| Lokale Electron-Oberfläche | Zeigt Adressleiste, Tabs und Dashboard. Das eigene Protokoll liefert fünf fest benannte Oberflächendateien. Nur Nachrichten des Hauptframes dieser Oberfläche erreichen privilegierte Befehle. |
| Chromium-Webinhalte | Je Tab ein WebContentsView mit Renderer-Sandbox, Kontextisolation und deaktiviertem Node-Zugriff für Webseiten. Der Elternprozess verwaltet Navigationen, neue Fenster, Berechtigungen und Speicher. |
| Sitzungsidentität | Eine zufällig benannte flüchtige Partition verbindet die Tabs einer Identität. Die Engine verwaltet Cookie-Attribute, Drittanbieterbeschränkungen und Partitionierung. Beim Wechsel werden die alten Tabs geschlossen und neue Tabs an eine neue Partition gebunden. |
| Filter | Der C++17-Kern erzeugt prüfbare Regeln. Die Adapter erhalten den Anfrage- und Dokumentkontext. Webanwendungen nutzen im Alltagsschema die Inhaltsrichtlinien ihrer Anbieter. Zusätzliche strenge Profile sind anwählbar. |
| Netzwerkausgang | Der Elternprozess stellt einen eigenen Ausgang vor der ersten Webnavigation ein. Ein gesetzter SOCKS5-Eintrag hat keinen direkten Ersatzausgang. Die Systemroute ist der Ausgangszustand. |
| Gecko | Separat gestartete native Firefox-Kopie mit temporärem Profil, Firefox-Prozessisolation, lokal eingebauter WebExtension und Elternprozess-Sperre bis zur Bestätigung der Filterbereitschaft. |
| Bereinigung | Chromium nutzt zusätzlich einen überwachten Hilfsprozess für das temporäre Laufzeitverzeichnis. Gecko entfernt die temporären Arbeitsbereiche nach dem Ende des Kindes. |

## Sammlung und Medien in Chromium

Der Elternprozess verwaltet ein freiwilliges Profil über profile.cjs. SQLite serialisiert Änderungen verschiedener Instanzen. Jede Transaktion liest und verändert den aktuellen verschlüsselten Datensatz. Normaler Browserverlauf und Cookies bleiben an die flüchtige Sitzung gebunden. Ein isolierter Preload meldet bei entsperrtem Profil über einen einseitigen Kanal Anmeldevorschläge. Der Empfänger prüft Hauptframe, Tab, HTTPS-Ursprung und Feldgrößen. Gespeicherte Passwörter erscheinen weder in Zustandsmeldungen noch in der Listenansicht.

documents.cjs liest die Originalantwort der Hauptnavigation und ermittelt Medien im Tab und seinen eingebetteten Frames. Die lokale UI zeigt fremden Quelltext über textContent. Medienaufträge akzeptieren eine vom Browser erzeugte Angebots-ID. Dateien und Segmente werden im autorisierten Chromium-Kontext gelesen. Playlist-Parsing und lokales Zusammenführen laufen in separaten Worker-Threads. Diese Threads teilen die Berechtigungen des Elternprozesses. Die Laufzeitmodule, Parsergrenzen und Eingabeformate gehören zum Auditumfang. Die Wiedergabeaufnahme verwendet eine eigene isolierte JS-Welt und das konkrete Videoelement. Exportaufträge mit DRM-Kennzeichnung oder verschlüsseltem Wiedergabeereignis werden abgelehnt.

## Projektstruktur

| Verzeichnis | Inhalt |
| --- | --- |
| core/ | Autoritative C++17-Entscheidungstabellen und Generator |
| engines/gecko/ | Native Richtlinien, Bootstrap, WebExtension, gemeinsamer Regeladapter, 17 Dashboard-Sprachen |
| engines/chromium/ | Electron-Hauptprozess, Netzwerkfilter, lokales Dashboard, verworfene Sitzungsdaten und deren Bereinigung |
| desktop/ | Gecko-Starter, Chromium-Entwicklungsstart, nativer macOS-Integritätsstarter |
| tools/ | Compileraufrufe, Paketaudit, Laufzeitbezug, lokale End-to-End-Prüfungen, regelbeschränkter Add-on-Import |
| packaging/ | Gepinnte Eingaben, ASAR-Erstellung, Fuses, Installer, optionale Publisher-Signierung |
| tests/ und .github/workflows/ | Kern- und Adaptertests, lokale Fixtures und native CI-Matrix |
| docs/ | Datenschutz, APIs, Bedrohungsmodell, Abnahmen und öffentlicher Prüfumfang |

## Browserleiste und TMP Scraper Sender

Die lokale Oberfläche zeichnet die vier Leisten. Native Menüs öffnen sich vor der separat gerenderten Website. Die Höhe der sichtbaren Leisten bestimmt die Oberkante des Webinhalts. Favoritensymbole stammen aus schon geladenen Seitendaten. Der Lesezeichenimport liest auf Anforderung eine lokale HTML-Datei und speichert die validierten HTTP(S)-Ziele im entsperrten Profil.

Der Hauptprozess bindet einen Sendeauftrag an den ausgewählten Tab, sein Dokument, die Sitzung und deren Netzausgang. Eine getrennte Skriptwelt liest den zugelassenen Hauptframe. Ein eigener flüchtiger Netzwerkkontext reicht die bereinigten Daten als JSON an das feste Ziel weiter. Das Menü und die Freigaben liegen außerhalb der Webseite. Der Benutzer erreicht beide über das Spinnensymbol oder über „Extras“. Implementierung und Testpfade stehen in [Version 0.5.0](Version-0.5.0.md).

## Bedrohungsmodell

Webinhalte, eingebettete Dienstleister und externe Regelimporte gehören zur Angriffsfläche. Die lokale Oberfläche, die unveränderte Engine, das Betriebssystem und die Installationsquelle sind Teil der Vertrauensbasis.

| Risiko | Schutz in 0.5.0 | Prüfgrenze |
| --- | --- | --- |
| Abhören | Native Berechtigungsfilter für Eingabe und Aufnahme, gesperrte Spracherkennung und RTC-Oberflächen. Web Audio zur Wiedergabe ist pro HTTPS-Origin optierbar. | Virtuelle und echte Medieneingänge auf jeder Zielplattform unabhängig nachprüfen. HTML-Medienton ist eine Ausgabefunktion. |
| Wiedererkennung über mehrere Sites | Native Cookie-Trennung, flüchtiger Storage, begrenzte Trackingregeln, blockierte Pings, Seitenwechsel ohne wiederholte POSTs. | Ein Betreiber kann eigene Logins, serverseitige Daten oder Verhaltensmerkmale zusammenführen. |
| Fingerprinting | Gecko nutzt Resist Fingerprinting und Letterboxing. Chromium reduziert Client Hints und verwendet pro Identität einen kleinen CPU-Pool für Dokumente und Worker. | Chromium lässt CSS, Canvas, Grafik, feste Systemparameter und Webfonts im Alltag zu. Eine allgemeine Unsichtbarkeit des Geräts ist unbewiesen. |
| Wiedererkennung über Netze | Konfigurierbare SOCKS5-Routen, verbotener Direkt-Fallback bei explizitem Ausgang, WebRTC-Beschränkung. | Ein Anbieter, Betreiber mehrerer Ausgänge oder globaler Beobachter kann Verkehr zuordnen. Die Ziel-IP/Region hängt vom Netzweg ab. |
| Lokaler Zugriff | Flüchtige Profile und Trennung der Oberfläche vom Renderer. | Administratoren, kompromittierte Engine, Betriebssystem, Swap, Sicherungen und absichtliche Downloads liegen außerhalb der lokalen Löschgarantie. |
| Manipulierte Distribution | Hash-Lock, ASAR, native Plattformprüfungen und reproduzierbarer Paketbau. | Herausgeberzertifikate, unabhängige Neubauten und ein externer Audit stehen aus. |

## Roadmap und Freigabekriterien

| Stufe | Zuständigkeit | Abnahmekriterium |
| --- | --- | --- |
| 0.5.0 · Oberfläche und Sender | Paketprüfung und nativer Linux-Test | Gleiches ASAR auf vier Zielen. Geprüfte manuelle und automatische Übertragung im lokalen Testnetz. Die nächsten Freigaben umfassen native Windows- und macOS-Abnahme, Signierung und externes Review. |
| 0.4.0 · Entwicklungskandidat | Entwicklung | Chromium besteht die Linux-Proben für Sammlung und Medien. Der Gecko-Adapter behält eine separate Abnahme. |
| Native Plattformabnahme | Windows/macOS-QA, Linux-QA | Installation, Upgrade, Entfernung, URLs, Unicode/RTL-Oberfläche, Schlafmodus und Crash-Recovery auf echten Zielgeräten protokolliert. |
| Geräte- und Netzaudit | Sicherheitsteam | OS-Geräteöffnungen und Paketmitschnitt mit Positivkontrolle; kein unbegründeter Verkehr bei Start, Leerlauf und Ende. |
| Externe Prüfung und DSFA | Unabhängige Reviewer, Verantwortlicher, ggf. Datenschutzbeauftragter | Bericht und Nachtest dokumentiert; offene Risiken bewertet und Verantwortlichkeiten benannt. |
| Signierte Freigabe | Release-Verantwortliche | Authenticode, Developer ID, Notarisierung, signiertes Hashmanifest, unabhängiger Nachbau und Wiederherstellungstest der Schlüssel. |
| Wartung | Engine-Verantwortliche | Neue Upstream-Sicherheitspatches zeitnah auf beiden Produktlinien prüfen und freigeben; betroffene Builds bis zur Prüfung kennzeichnen. |

Die Meilensteine sind überprüfbar. Ein Veröffentlichungsdatum ergibt sich aus verfügbaren Prüfern, Geräten und behobenen Findings.

## Lokaler Videoexport in 0.5.1

Der Medienkatalog ordnet beobachtete Wiedergabeinformationen dem Dokument, Frame, Ursprung und Beitrag zu. Bei einem Wechsel der Reel-Adresse verwirft der Browser die vorherige Auswahl. Die Formaterkennung und die erlaubten Medienhosts stehen in `engines/chromium/meta-media.cjs`. Den Transfer führt das ausgewählte Dokument über seine bestehende Chromium-Sitzung aus. Ein lokaler Worker schreibt die Ton- und Bildpakete in die Zieldatei. Die Freigabe des TMP Scraper Senders ist von diesem Vorgang unabhängig.
