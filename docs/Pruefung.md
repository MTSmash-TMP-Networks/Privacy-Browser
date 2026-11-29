# Prüfbericht · Privacy Browser 0.5.1

## Videoexport vom 28. November 2026

| Prüfung | Beobachtung |
| --- | --- |
| Ausgelieferte Anwendung unter Linux | Der Programmstart aus dem entpackten DEB öffnete ein natives Browserfenster. Ein Linux-Prüftreiber lud das originale Anwendungsarchiv aus dem 0.5.1-DEB in Electron 45.5.0 mit aktiver Sandbox. Der Test bedient die reguläre UI-Schnittstelle. Für die automatisierte Dateiwahl liefert der Prüftreiber den Pfad an den nativen Speicherdialog. |
| Instagram-MP4 | Bei zwei Reels mit unterschiedlichen Bildern und Tönen wählte die Anwendung trotz gemeinsam vorgeladener Daten jeweils den richtigen Beitrag. Eine abgelaufene HD-Adresse führte zur funktionierenden Alternative. Beim Wechsel per History-API wurde die alte Auswahl ungültig. |
| Facebook-MP4 | Ein Sitzungs-Cookie erlaubte dem Testplayer genau einen GraphQL-Aufruf. Das inline gelieferte DASH-Manifest verband die richtige Bild- mit der richtigen Tonspur. Ein lokaler CDN-Server lieferte zunächst nur 512 Bytes und erlaubte die vollständigen Bytebereiche mit dem korrekten signierten Parametertext. |
| Kontrolle der gespeicherten Dateien | FFprobe fand bei allen drei MP4-Dateien eine Ton- und eine Bildspur und rund drei Sekunden Laufzeit. FFmpeg dekodierte jeden Videoframe. Die Prüfsumme über alle Bilder und ein zusammenhängender PCM-Ausschnitt von zwei Sekunden stimmten bei jeder Datei mit dem jeweiligen Ausgangsclip überein. |
| Player-Aufnahme | Einen pausierten Clip mit Endlosschleife und einer Ausgangsposition von 1,5 Sekunden als WebM gespeichert. Die Aufzeichnung lief ab Anfang, endete selbstständig, enthielt Bild und Ton und stellte Pause, Schleife sowie Position wieder her. |
| Fehler und Sitzungsgrenzen | Eine geschützte Quelle war gesperrt. Ein abgelaufener Verweis ließ eine bestehende Datei unverändert. Der Identitätswechsel leerte die Auswahl. Temporäre Downloadordner wurden aufgeräumt. |
| Bestehende Funktionen | Regressionstest mit direkter MP4, Bytebereichen, HLS, DASH, AES-128-HLS, Live-Ende und Abbruch, eingebettetem Player, Blob, WebM und lokalem verschlüsseltem Profil. 670 C++-Prüfungen, 42 Node-Tests und 12 Python-Tests bestanden. |
| Plattformpakete | Alle 53 Anwendungsdateien in jedem der vier Installer mit dem Quellbaum verglichen. Geprüft wurden je 83 weitere Linux-Einträge, 72 Windows-Nutzdateien und 590 weitere Einträge pro macOS-Ziel sowie die plattformspezifischen Integritätsreferenzen. |
| Nachbau | Zwei getrennte Builds aus den geprüften 0.5.0-Paketen lieferten auf allen vier Zielen bytegleiche Installer. Das Anwendungsarchiv hat SHA-256 `939d73bd38e15cc285f513a3820e16e71e364632751ac3c4d20515973df329dc`. |
| Öffentliche Plattformen | Anonyme Aufrufe eines öffentlichen Instagram-Reels und einer Facebook-Videoseite konnten aus der Prüfumgebung keine Seite laden. Beim konkret gemeldeten Instagram-Link meldete der ausgelieferte Browser vor dem Laden des Dokuments ERR_EMPTY_RESPONSE. Mit dessen exakter /reels/-Adresse, einer reinen numerischen Medienkennung und einem synthetischen Video gelang die lokale MP4-Prüfung. Der Inhalt des Original-Reels und die Anmeldung an einem echten Konto bleiben ungeprüft. |

Der lokale Test erzeugt Medien und Zertifikate in einem temporären Verzeichnis. Seine SOCKS5-Weiterleitung verbindet die vier verwendeten Testnamen ausschließlich mit dem lokalen HTTPS-Server. Die produktive Anwendung enthält weder Prüfzertifikate noch diese Weiterleitung. Native Installation und Bedienung unter Windows und macOS stehen aus. Die Pakete sind unsigniert und die macOS-Installer sind nicht notarisiert.

```sh
python3 tools/test_meta_videos.py /pfad/zu/electron --asar /opt/privacy-browser/resources/app.asar
```

## Basisprüfung 0.5.0

| Prüfung | Beobachtung |
| --- | --- |
| Linux-Desktop | Den im veröffentlichten DEB enthaltenen Browser mit aktiver Sandbox gestartet. Deutsche und englische Menüleiste, neue Tabs, Adressfeld, Spinnenmenü und Statusmeldung waren sichtbar. Ein per Stern im lokalen Testprofil gespeichertes Lesezeichen erschien in der Symbolleiste. |
| Tatsächlicher Plugin-Versand | Vier lokal bereitgestellte Testseiten mit dem Browser geöffnet. Der Prüfdienst empfing genau zwei POSTs, einen nach „Seite jetzt senden“ und einen nach Navigation mit freigegebenem Automodus. Beide hatten die fünf erwarteten JSON-Felder und die bereinigten URLs. Der Browser meldete HTTP 201. |
| Datenschutzkontrollen | Passwortfeld auf der dritten Seite erkannt und im Plugin-Menü gemeldet. Beim Wechsel zum zweiten Ursprung erlosch das A. Beide Seiten erzeugten keinen POST. Testwert aus Formular, verborgenem Text, HTML-Kommentar und URL-Parameter fehlte in den empfangenen Daten. Der Empfänger sah weder Cookies noch Authorization noch Referrer. |
| Testnetz | Ein ausschließlich auf Loopback gebundener SOCKS5-Testdienst stellte die beiden synthetischen Webursprünge und den Indexer lokal bereit. Die Verbindung zum Betreiber und seine serverseitige Aufbewahrung sind offen. |
| Automatisierte Regression | 670 von 670 C++-Prüfungen, 38 von 38 Node-Tests und 12 von 12 Python-Tests bestanden. Hinzu kommt der Prüflauf für die Berechtigungen und Netzwerkaufrufe des eingebauten Gecko-Filters. |
| Pakete und Quellen | Alle 52 Dateien des eingebetteten ASAR stimmen pro Plattform mit dem bereitgestellten Anwendungscode überein. Die Paketprüfung verglich 83 weitere Linux-Einträge, 72 Windows-Nutzdateien und je 590 macOS-Einträge mit dem geprüften Vorgänger. Geprüft wurden auch Architektur, Versionsmetadaten, Windows-Integritätsreferenz, macOS-Startprogramm und BOM. |
| Wiederholbarer Build | Zwei getrennte lokale Builds aus den gepinnten 0.4.0-Paketen ergaben auf allen vier Zielen bytegleiche Installer. SHA-256 des eingebetteten Anwendungsarchivs ist `da599e02aa4929be923c7bfbac90237bb8ee4216b0bb66d738efa355ee6a04c7`. |

Für Windows und beide macOS-Pakete stehen native Installation und Bedienprüfung auf den jeweiligen Betriebssystemen aus. Die vorliegenden Installer sind ohne Herausgebersignatur ausgeliefert. Die macOS-Pakete sind nicht notarisiert. Die Linux-Bedienprüfung erfolgte mit dem Programm aus dem entpackten DEB.

Zum Wiederholen des geführten Sendetests auf einem Linux-Desktop:

```sh
python3 tools/test_tmp_scraper.py /opt/privacy-browser/PrivacyBrowser
```

Artikel A einmal senden, den Automodus einschalten, Artikel B, Anmeldung und Andere Website aufrufen, dann den Browser schließen. Das Testprogramm prüft die tatsächlich empfangenen Daten und kapselt die Profilablage in einem temporären Testordner.

## Frühere Abnahme der Basis 0.4.0


Linux-Tests der Chromium-Ausgabe im November 2026 mit Electron 45.5.0 und Chromium 156.0.8078.109. Die separat ausgewiesenen Gecko-Ergebnisse stammen aus der Vorschau mit Firefox 160.0.1. Die öffentliche Website-Abnahme prüfte das Laden von Inhalt und Seitentitel. Der lokale Testshop prüfte Zustandsänderungen direkt an beiden Servern.

| Gegenstand | Ergebnis |
| --- | --- |
| C++17 und Adapter | 670 von 670 Kernprüfungen mit AddressSanitizer und UndefinedBehaviorSanitizer. 29 von 29 Node-Tests und 12 von 12 Python-Tests bestanden. LeakSanitizer war in dieser Testumgebung aus. |
| Warenkorb und Anmeldung | Eigene HttpOnly-Sitzungscookies beim API-Aufruf, Warenkorb in localStorage, IndexedDB, CORS-Schrift, externes CSS und JavaScript, Bild, Worker, WebSocket, ETag/If-Match, echter domainübergreifender Formular-POST und 303-Rückleitung. Der Pixel-Kontrollpfad blieb leer. |
| Chromium-Identität | Zwei Tabs teilten den Warenkorb. Ein Zahlungsfenster lieferte eine Nachricht an seinen Opener. Der manuelle Wechsel schloss die Tabs und entfernte Webspeicher sowie Anmeldecookie. Das temporäre Sitzungsverzeichnis wurde nach dem Prozessende entfernt. Kurzlebige Worker beendeten den Tab nicht. |
| Eingebettete Inhalte | Derselbe eingebettete Dienst auf Hauptseite A, dann B und erneut A. Chromium trennte die CHIPS-Cookies und localStorage nach Hauptseite. Das gewöhnliche unpartitionierte Drittanbieter-Cookie blieb gesperrt. |
| Audio | Tatsächliches Ende einer WAV-Wiedergabe in HTML. Auf explizit freigegebenem HTTPS-Ursprung wurde ein Web-Audio-Oszillator abgespielt. Zweiter Ursprung, OfflineAudioContext, Mikrofon und RTC wurden separat negativ geprüft. Physische Audio-Hardware war kein Teil dieser Messung. |
| Geänderter Netzweg | Zwei lokale SOCKS5-Server protokollierten den Aufruf desselben kontrollierten Namens nacheinander. Bei unerreichbarem Ausgang meldete die Seite einen Ladefehler. Am direkt erreichbaren Ziel traf keine Ersatzanfrage ein. Eine Messung mit öffentlichen IP-Adressen in verschiedenen Ländern steht aus. |
| Öffentliche Inhalte | Python.org, die HTTP-Dokumentation der MDN Web Docs und die W3C-Startseite lieferten unter Chromium die erwarteten Titel und lesbaren Seiteninhalt. Für diese Umgebung wurde das vorhandene verwaltete Netzgateway mit dessen vertrauenswürdiger CA verwendet. Die TLS-Prüfung war aktiv. Das öffentliche MDN-Beispiel flower.mp4 wurde über die reguläre Videofunktion gespeichert (1.128.375 Byte). ffprobe las seine Videospur und eine Laufzeit von 5,055 Sekunden. |
| Eigene Pakete | Das ausgelieferte Linux-Programm durchlief den lokalen Kaufablauf bei zwei Kaltstarts. Windows-PE und die beiden nativen macOS-Starter, BOM, Payload und ASAR-Pins wurden entpackt und geprüft. Beide macOS-Pakete enthielten je 271 unveränderte Einträge des inneren Upstream-Bundles. Das ASAR war bei allen vier Zielen identisch. |
| Reproduzierbarkeit | Zwei separate Paketbauten je Ziel mit identischer Toolchain ergaben für alle vier Chromium-Installer dieselben SHA-256-Werte. Die Referenzen stehen in rebuild-sha256.txt. |
| Lieferkette und Audit | npm audit meldete für den gepinnten Build-Werkzeugbaum zum Prüfzeitpunkt null bekannte Schwachstellen. Auch der gepinnte Medien-Werkzeugbaum meldete beim npm-Audit null bekannte Schwachstellen. Die Prüfung von Rechten, CSP und ausführbaren Bestandteilen der eingebauten Erweiterung bestand. Das ist keine externe Sicherheitszertifizierung. |
| Sammlung und Passwortverwaltung | Zwei unabhängige Browserstarts mit demselben lokalen Profil. Anmeldungsvorschlag nach POST bestätigt, Zugangsdaten für den passenden HTTPS-Ursprung ausgefüllt, anderer Ursprung abgewiesen. Lesezeichen umbenannt, entsperrt und gelöscht. Optionale Chronik wieder geöffnet und geleert. Falsches Passwort, verändertes GCM-Tag und konkurrierende Profilzugriffe separat geprüft. |
| Ursprünglicher Quelltext | Im Browser ersetztes DOM und ursprünglich ausgeliefertes HTML unterschieden sich. Die lokale Quelltextansicht zeigte den ursprünglichen Antworttext. Der Server zählte genau einen Formular-POST. |
| Videoexport | Direkte MP4 sowie Blob bytegenau mit dem Original verglichen. HLS, Standard-AES-128-HLS mit für den Test bereitgestelltem Schlüssel, Livemitschnitt und DASH mit getrennter Tonspur ergaben jeweils eine einzelne durchsuchbare MP4. ffprobe bestätigte Bild und Ton, und FFmpeg dekodierte ein Bild nach einem Sprung in die Filmmitte. Der WebM-Mitschnitt des laufenden Videoelements enthielt ebenfalls Bild und Ton. Auch ein Video aus einem fremden Frame sowie ein per Sitzungscookie geschützter Teilbereichsabruf wurden bytegenau gespeichert. Ein Abbruch bewahrte die vorab vorhandene Zieldatei. Für ein DRM-markiertes DASH-Manifest entstand keine Zieldatei. Der Nachtest verwendete das ASAR aus dem fertig gebauten Linux-DEB. |
| Gecko | Unter 0.3.0 bestand ein Lauf den Testshop einschließlich Worker, WebSocket und Checkout. Bei zwei Kaltstarts mit der vorherigen Vorschau 0.3.1 lud die Hauptseite, der Checkout erreichte die Abschlussseite innerhalb des Prüffensters von 35 Sekunden nicht. Der native Identitätsbefehl im Extras-Menü erreichte den Starter. Bei fehlender Filterkomponente erhielt der Testserver keine Anfrage. Je sieben Geräteoberflächen in Hauptseite, Fremdframe und Worker mit funktionierendem JavaScript waren gesperrt. |

## Offene Abnahmen

In wiederholten Headless-Läufen des optionalen Gecko-Adapters blieben einzelne eingebettete Seitenaufrufe aus. Eine plattformübergreifende Freigabe dieses Adapters bleibt offen. Chromium ist der Standard für die vier eigenständigen Installer.

Native Installations- und Nutzungstests auf Windows und macOS, Authenticode, Developer ID, Notarisierung, eine unabhängige Reproduktion und ein externes Sicherheitsaudit stehen aus. Reale Bankkonten, Bezahldaten, DRM-Abonnements, ein bestimmtes VPN-Land und alle existierenden Webseiten waren nicht Gegenstand der Tests.

## Nachtest

Die in Build.md beschriebenen gepinnten Laufzeiten und Werkzeuge werden vorausgesetzt. Die folgenden Befehle verwenden lokale HTTP(S)-Testserver. Der Linux-Audiotest benötigt OpenSSL und NSS certutil. Er erstellt eine kurzlebige Test-CA mit eigenem Vertrauensspeicher.

~~~sh
python3 tools/build.py --test --engine chromium
python3 tools/e2e_desktop.py chromium /pfad/zu/electron
python3 tools/test_proxy.py /pfad/zu/electron
python3 tools/test_partition.py chromium /pfad/zu/electron
python3 tools/test_audio_output.py /pfad/zu/electron
python3 tools/test_browser_tools.py /pfad/zu/electron
python3 tools/probe_installed.py /opt/privacy-browser/PrivacyBrowser
python3 tools/e2e_desktop.py gecko /pfad/zum/firefox-verzeichnis
python3 tools/test_gecko_gate.py /pfad/zum/firefox-verzeichnis
python3 tools/test_gecko_identity.py /pfad/zum/firefox-verzeichnis
~~~

