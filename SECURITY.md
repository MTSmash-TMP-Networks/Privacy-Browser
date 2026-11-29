# Sicherheitsmeldungen und externe Prüfung

Die Fassung 0.6.6 ist ein Entwicklungskandidat. Für die eigene Anwendung ist bislang kein externer Auditbericht erschienen. Mozilla, das Electron-Projekt und die EFF haben diese Distribution nicht abgenommen.

## Vertrauliche Meldung

Bei einer Veröffentlichung aktiviert der Herausgeber „Private vulnerability reporting“ im jeweiligen Repository und hinterlegt hier seinen verifizierten Kontakt und seinen öffentlichen Schlüssel. Bis dahin eignet sich ein privat vereinbarter Kanal mit dem Herausgeber. Bitte im Bericht Engine, Betriebssystem, Build-Prüfsumme, Auswirkung, beobachtetes Verhalten und möglichst ein minimales lokales Testdokument angeben. Keine echten Kundendaten, Cookies oder Audiodateien mitschicken. Für Upstream-Fehler gibt es eigene Meldewege. [Mozilla](https://www.mozilla.org/security/bug-bounty/) · [Electron](https://www.electronjs.org/docs/latest/tutorial/security)

## Prüfauftrag für unabhängige Reviewer

Der Prüfgegenstand ist der unveränderte Quellstand und der dazugehörige Installer samt SHA-256. Der Reviewer erhält die Paketliste, den positiven und negativen lokalen Netzwerkprüffall und das Bedrohungsmodell. Die Person, die Änderungen entwickelt hat, soll den externen Bericht nicht selbst freigeben.

| Arbeitspaket | Nachweis |
| --- | --- |
| Gecko-Start und Add-on | Filter als eingebaute Ressource, gültiger privater Kontext, Startabbruch bei entfernten Dateien, Verhalten bei Deaktivierung während einer Sitzung |
| Chromium-Oberfläche | Trennung der lokalen Oberfläche vom fremden Renderer, Herkunft jeder privilegierten Nachricht, erlaubte Navigationen, Dateizugriffe und externe Protokolle |
| Audiogeräte | Virtuelles Eingangs- und Ausgabegerät mit funktionierender Positivkontrolle, fünf Minuten Leerlauf, Medienseiten, Frame, Worker, keine Geräteöffnung im Produktpfad |
| Netzwerk und Tracking | DNS, UDP und TLS mit externem Beobachter über Kaltstart, Navigation, Fehler, Leerlauf und Ende auf allen drei Plattformen prüfen |
| Sitzungsdaten | Normales Beenden, Prozessabbruch, aktiver Parallelstart und Neustart. Profil, temporäre Dateien, Swap- und Crashdump-Grenzen getrennt protokollieren |
| TMP Scraper Sender | Freigabe nach Ursprung, Tabwechsel während Erfassung, Zielbindung, Schutz vor Umleitung, Feldbereinigung und Klartextrisiko des vorgegebenen HTTP-Dienstes prüfen. |
| Lieferkette | Unabhängiger Neubau, Vergleich der unsignierten Artefakte, Schlüsselherkunft, Softwarestückliste, Lizenzen, Widerrufstest |

Die Freigabeunterlagen nennen Prüfer, Auftrag, Datum, Prüfsummen, Einschränkungen, Findings, Korrekturen und Nachtest. Eine Beteiligung einer Organisation wird erst nach deren Zustimmung veröffentlicht. Das Projekt enthält keine aktive Kontaktaufnahme.

Version 0.5.6: Die Speichererkennung ist vom Autofill getrennt. Sie akzeptiert nur vertrauenswürdige Nutzeraktionen im aktiven HTTPS-Hauptframe ohne Zertifikatsausnahme. Ein Benutzername aus einem Anmeldeschritt wird maximal zwei Minuten im Arbeitsspeicher des Browserprozesses gehalten, nur für denselben Tab und Ursprung; Sperren, Tabwechsel, Originwechsel und Deaktivierung verwerfen ihn. Passwörter werden erst nach Bestätigung im verschlüsselten Profil gespeichert. Login-Erkennung ist heuristisch und kein Nachweis einer erfolgreichen Serveranmeldung.

Version 0.5.7: Verzögerte vertrauenswürdige Formular-Absendungen dürfen nach einer höchstens fünf Sekunden zurückliegenden passenden Nutzeraktion am selben Formular eine Speicherabfrage erzeugen. Es gibt keine Hintergrund-Erfassung von Tastatureingaben oder Netzwerk-Passwörtern. Die manuelle Übernahme erfordert ebenfalls eine Bestätigung. Kein AutoFill über Origins hinweg; kein neues Recht für eingebettete Frames.

Version 0.5.8: Nur vertrauenswürdige Änderungen an Passwortfeldern aktivieren die lokale Lebenszyklus-Erkennung. Erst eine passende Benutzeraktion übergibt eine mögliche Anmeldung an den Hauptprozess (maximal 15 Sekunden); Navigation oder Entfernen des Feldes kann eine Bestätigungsabfrage auslösen. Kein automatisches dauerhaftes Speichern, keine Netzwerk- oder Tastenprotokollierung. Bei Sperren, Tabwechsel, deaktivierter Speicherabfrage und expliziter Browsernavigation wird der Kandidat verworfen. Login-Diagnose auf ausdrückliche Anforderung: Ursprung und Formular-/Feldzählwerte, keine Werte, Namen, Cookies, URL-Parameter oder HTML. Keine zusätzlichen Node- oder Frame-Rechte. Autofill bleibt auf exakte HTTPS-Origin und sichere Formularziele beschränkt.

Version 0.5.9: Autofill erkennt weitere sichtbare, eindeutig zugeordnete Kontofelder, offene Shadow Roots sowie explizite versteckte oder schreibgeschützte Kontohinweise. Benutzername-only-Schritte erhalten kein Passwort. Bei mehreren Konten wird nur eine bereits sichtbare oder explizit markierte, exakt passende Kennung verwendet. HTTPS-Origin, Formularziele, aktiver Tab, entsperrtes Profil und Ausschluss von Zertifikatsfehlern bleiben zwingend. Keine automatische Kontowahl bei leerer Kennung. Keine Unterstützung für Cross-Origin-Frames oder fremde Formularziele.

Version 0.6.0: Der TMP Scraper erfasst weitere Bild-URLs aus responsiven und Lazy-Loading-Bildern, CSS-Hintergruenden, SVG-Bildreferenzen, Videopostern und Vorschau-Metadaten. Keine zusaetzlichen Abrufe, keine Cookie- oder Header-Weitergabe, keine binaeren Bilddaten, keine neuen Frame-Rechte. Bild-URLs mit erkannten vertraulichen oder Signaturparametern werden ausgelassen statt unbrauchbar gekuerzt. Die vorhandene manuelle Freigabe bzw. origin-gebundene Auto-Freigabe, der feste HTTP-Empfaenger und das bestehende JSON-Schema bleiben unveraendert.

Version 0.6.1: Updates nur nach lokalem Import eines verifizierten RSA-Herausgeberschluessels. Signiertes Manifest, SHA-256 und Plattformbindung; keine Abwaertsversionen. Direkte HTTPS-Verbindung zu GitHub nur nach Freigabe; automatische Pruefung optional, Installation bestaetigungspflichtig. Systeminstaller bleiben unveraendert, keine Abschaltung der OS-Sicherheit.

Version 0.6.2: Die manuelle visuelle Kopie verwendet berechnete Layout-Eigenschaften und bettet nur begrenzte, bereits geladene Rasterbilder ein. Keine neuen Netzabrufe, keine Cookie-Weitergabe, keine aktiven Seitenskripte. Die bestehende HTTP-Schnittstelle bleibt unverschluesselt; deshalb ist die visuelle Kopie manuell zu bestaetigen und nur fuer oeffentliche Seiten gedacht. Empfaenger muss HTML zusaetzlich isoliert anzeigen. Keine Garantie fuer vollstaendige Darstellung. Der automatische kompakte Versand bleibt getrennt. Releases werden lokal vom Betreiber signiert; der private Schluessel wird nicht in Git oder GitHub Actions gespeichert.

Version 0.6.3: Das Info-Fenster verwendet ausschliesslich lokale, explizit freigegebene UI-Ressourcen. Es hat keine Preload-Bridge, keine Netzwerkverbindung, kein Node.js im Renderer und keinen Zugriff auf Webseiten oder Anmeldedaten. Signaturpruefung, Sandbox, Profilpfade und Update-Kanal bleiben unveraendert. Herstellerangaben in Installern sind keine Betriebssystemsignatur oder Notarisierung.

Version 0.6.4: Native Datei-Downloads bleiben an einen registrierten Tab und dessen aktive Sitzung gebunden. Speicherziel durch den nativen Dialog; keine automatische Dateiausfuehrung. Download-Metadaten sind sitzungsgebunden, ohne URL-Parameter oder lokale Pfade im UI. Die eng begrenzte CHIP-Weiterleitung wird nur bei GET-Hauptnavigation im ausgewogenen Modus angewandt, wenn beide Ziele den Filterregeln entsprechen. Der eingebettete signierte HTTPS-Link bleibt unveraendert. Kein generisches URL-Unwrapping, keine neue Ausnahme fuer Cookies, Zertifikate oder Tracker. Die Browserkennung entfernt Produkt- und Electron-Zusaetze, ohne eine falsche Engine-Version vorzugeben.

Version 0.6.5: Die Startseiten-Einstellung liegt im vorhandenen AES-GCM-Profil; kein automatischer Abruf vor Entsperrung. Nur ausdruecklich gespeicherte HTTP(S)-Adressen ohne eingebettete Zugangsdaten sind zulaessig. Der lokale DOM-Inspektor arbeitet im isolierten Renderer-Kontext, begrenzt seine Ausgabe und liest keine Formularwerte, Skripttexte, Cookies, Storage oder HTTP-Header. Links werden ohne Query und Fragment dargestellt. Analyseberichte werden nicht dauerhaft gespeichert oder gesendet. Die Sandbox, Update-Signatur und bestehenden Netzwerkregeln bleiben unveraendert.

Version 0.6.6: CHIP-Zielauflösung zusätzlich an der Browser-Navigationsgrenze und bei erkannten GET-Download-Popups. Beide Hosts müssen im ausgewogenen Modus den Regeln entsprechen. Signierte Ziel-URL bleibt unverändert; keine generische Freigabe von Redirects oder anonyme Download-Zuordnung. Diagnose ausschließlich lokal im aktiven Tab, maximal 16 Ereignisse, nur Host, Statuscode und fest begrenzte Fehler-/Regelbezeichnungen; keine URL-Parameter, Cookie-/Headerwerte oder Dateiinhalte. Wiederholen nur auf Benutzeraktion, kein automatischer Retry und keine Lockerung der Sandbox oder Zertifikatsprüfung.
