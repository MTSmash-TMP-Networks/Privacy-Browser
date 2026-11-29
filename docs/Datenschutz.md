# Datenschutz und Datenschutz-Folgenabschätzung

## Information für Nutzer

Der Browser benötigt kein Konto. Eigene Produktserver, Nutzungsanalyse, Online-Rechtschreibkorrektur, automatische Fehlerberichte und ein Updateabruf beim Start sind im Produkt nicht eingerichtet. Eine von Ihnen aufgerufene Website und die zur Namensauflösung bzw. Übertragung verwendeten Dienste erhalten technisch erforderliche Verbindungsdaten. Dazu gehören je nach Kontext öffentliche IP-Adresse, Domain, Abrufzeit und die angefragte URL beim Zielserver. Formularinhalte und Anmeldedaten können bereits beim Eingeben oder automatischen Ausfüllen von der aufgerufenen Website gelesen werden. Ein Login kann auch eine frische Sitzung mit früheren Besuchen verbinden.

| Daten | Zweck und Empfänger | Dauer |
| --- | --- | --- |
| Adressen, flüchtiger Verlauf, First-Party-Cookies | Navigation und angemeldete Sitzung; Browser und jeweils berechtigter Zielserver | Lokaler Browser bis Sitzungsende; geeignete First-Party-Cookies werden bei entsperrtem Profil standardmäßig zusätzlich verschlüsselt gespeichert (abschaltbar). Eigene Aufbewahrung des Webdienstes getrennt. |
| Regeln, UA-Auswahl, aggregierte Zähler | Anzeige und Durchsetzung der eingestellten Schutzstufe | Lokal in der laufenden Sitzung. Keine zentral gespeicherte Chronik. |
| Temporäre Laufzeitverzeichnisse | Engine-interne Einstellungen und flüchtige Speicherbereiche | Normales Beenden mit Bereinigung nach Prozessende. Linux bevorzugt tmpfs. Bei Stromausfall oder defekten Dateirechten können Reste überleben. |
| Build- und Installationsdaten | Freiwilliges Beschaffen neuer Software durch den Betreiber | Die beteiligten Paket- bzw. Buildanbieter haben eigene Protokolle. Die vier Chromium-Installer enthalten die Engine. |
| Optionaler Proxy oder System-VPN | Der gewählte Betreiber kann Verbindungsmetadaten sehen. Der Webdienst sieht die öffentliche Ausgangs-IP. Eine im Browser eingegebene Suche erreicht nach Enter DuckDuckGo. | Aufbewahrung und Rechtsgrundlagen des jeweiligen Anbieters im betrieblichen Einsatz beurteilen. |
| Downloads | Vom Benutzer gespeicherte Dateien erreichen den ausgewählten Ordner. | Bis zur eigenen Löschung. |
| TMP Scraper Sender | Freiwillige Indexierung. Empfänger ist der unter tmp-search.de:7001 erreichbare Server. Versendet werden die bereinigte Seitenadresse, HTML, sichtbarer Text sowie Bild- und Video-URLs. | Freigaben gelten in der laufenden Browseridentität. Aufbewahrung und Löschung der empfangenen Kopien liegen beim Serverbetreiber. |
| Sicherheitsmeldungen | Nur bei freiwilligem Kontakt mit einem gewählten Empfänger | Gesonderter Zweck, eigener Meldeprozess und Löschfrist des Empfängers. |

Ohne angelegtes Profil führt Chromium die Chronik im Arbeitsspeicher. Ein freiwilliges lokales Profil speichert Lesezeichen, bestätigte Zugangsdaten, standardmäßig Website-Cookies und auf ausdrücklichen Wunsch die Chronik künftiger Besuche. Das Profil liegt unter PrivacyBrowser/Vault/profile.sqlite im Anwendungsdatenordner des Betriebssystemnutzers. Der Schlüssel wird mit scrypt aus dem Masterpasswort abgeleitet. Der Datensatz wird mit AES-256-GCM authentifiziert verschlüsselt. Beim Identitätswechsel, beim Sperren und beim Beenden verwirft der Browser seinen Schlüssel. Gegen einen Angreifer mit Zugriff auf einen laufenden, entsperrten Prozess schützt diese Dateiverschlüsselung nicht.

Beim Entsperren wird die Anmeldungserkennung für die Hauptseite aktiviert. Ein noch unbestätigter Vorschlag verbleibt höchstens 90 Sekunden im Speicher und wird nur nach einer Bestätigung gespeichert. Das Ausfüllen erfolgt auf Anforderung für den passenden HTTPS-Ursprung. Im Verlauf werden gängige Anmeldetoken-Parameter entfernt. Andere vertrauliche URLs, Titel oder Suchbegriffe können weiterhin im Verlauf stehen.

Videoabrufe verwenden die bestehende Browsersitzung und den gewählten Netzausgang. Der jeweilige Medienserver kann Abrufe sehen. Segmente und Zwischenstände werden während des Auftrags in einem privaten Unterordner am gewählten Ziel zusammengeführt. Bei Abschluss und regulärem Abbruch wird dieser Unterordner bereinigt. Ein harter Stromausfall kann Zwischendateien hinterlassen. Die fertigen vom Nutzer gespeicherten Dateien sind gewöhnliche Mediendateien. DRM wird respektiert. Die Wiedergabeaufnahme erfasst das gewählte Videoelement mit seinem Medienton. Browserbereinigung kann OS-Swap, DNS-Caches, Backups, Screenshots, Crashdumps des Betriebssystems und Protokolle fremder Betreiber nicht nachträglich löschen.

## DSFA-Arbeitsstand

Eine Softwaredistribution und ein konkreter Verarbeitungsvorgang haben unterschiedliche Zuständigkeiten. Vor einem betrieblichen Rollout bestimmt die betreibende Organisation für ihre Verarbeitung Verantwortlichen, Zwecke, Rechtsgrundlagen, betroffene Personen und Empfänger. Bei voraussichtlich hohem Risiko verlangt Art. 35 DSGVO eine Datenschutz-Folgenabschätzung vor der Verarbeitung. Art. 25 betrifft Datenschutz durch Technikgestaltung und datenschutzfreundliche Voreinstellungen. Art. 32 betrifft risikogerechte Sicherheit. Bleibt nach den Maßnahmen ein hohes Risiko, ist Art. 36 zur vorherigen Konsultation zu prüfen. [DSGVO, insbesondere Art. 5, 6, 13, 25, 32, 35 und 36](https://eur-lex.europa.eu/eli/reg/2016/679/oj)

| Prüffrage für den Betreiber | Projektbefund | Entscheidung oder Nachweis vor Einsatz |
| --- | --- | --- |
| Welche Verarbeitung ist notwendig? | Adressauflösung und Verbindungen werden für aufgerufene Seiten benötigt. Produktanalyse entfällt. | Netzwerkplan, ausgewählte Namensauflösung, freiwillige Diagnose und Betriebsprotokollierung benennen. |
| Welche Personen und besonderen Daten sind betroffen? | Die Software kennt die besuchten Inhalte vorab nicht. Angaben in Formularen können sensibel sein. | Einsatzkontext, Beschäftigte/Minderjährige und besonders schutzwürdige Nutzung bewerten. |
| Wie wahrscheinlich und schwer sind die Folgen? | Nachverfolgung, Gerätezugriff sowie Wiederherstellung können Offenlegung und langfristige Zuordnung ermöglichen. | Je Szenario Eintrittswahrscheinlichkeit und Schwere begründen, Kontrollen testen und Restrisiko dokumentieren. |
| Welche Maßnahmen sind verhältnismäßig? | Standardmäßig laufende Webanwendungen mit isolierten Cookies, gesperrten Aufnahmerechten, flüchtigen Sitzungen und lokalen Regeln. | Kompatibilität gegen Schutzgewinn abwägen; begründete Ausnahmen und Verantwortliche festhalten. |
| Wer überprüft und entscheidet? | Lokale Tests und technischer Prüfauftrag sind vorhanden. | DSB ggf. beteiligen, Betroffenenperspektive einbeziehen, Freigabe, Frist und Wiedervorlage protokollieren. |

**Änderungsprüfung 0.4.0.** Neu bewertet wurden Zugangsdaten, freiwillige persistente Chronik, ursprüngliche HTML-Antworten und lokale Videoexporte. Für gemeinsam genutzte Geräte sind persönliche Betriebssystemkonten, lokale Dateirechte, Sperrzeitpunkt und Backupzugriff zu dokumentieren. Die Organisation entscheidet über Aufbewahrungsdauer und Löschprozesse für gespeicherte Zugangsdaten und exportierte Dateien. Testergebnisse für Herkunftsbindung, Verschlüsselung, Löschung, Aufzeichnung und Netzweg stehen in Pruefung.md.

**Änderungsauslöser.** Neue Geräte- oder Netzwerkrechte, aktive Drittanbieter-Erweiterungen, ein persistentes Profil, Support-Telemetrie, ein neuer Updateanbieter oder ein Wechsel der Engine erfordern eine erneute Risikoprüfung. Zu jedem Release gehören Änderungsumfang, Prüfdatum, Testergebnisse, offene Risiken, Maßnahmenverantwortliche und Freigabeentscheidung. Dieses Arbeitsblatt ist noch keine unterschriebene DSFA für einen konkreten Betrieb.

## Änderungsprüfung für Version 0.5.0

Durch das Senden entsteht eine weitere Kopie der ausgewählten Seite. Auch ein angemeldetes Portal ohne Passwortfeld kann Kundennamen, Nachrichten oder interne Dokumente anzeigen. Der Filter entfernt Formularfelder und typische Anmeldeparameter. Andere personenbezogene Angaben im Seiteninhalt können den Empfänger erreichen. Der veröffentlichte Empfänger verwendet unverschlüsseltes HTTP. Auch bei einer über HTTPS besuchten Quellseite können Dritte auf dem Transportweg die übertragenen Daten lesen oder verändern.

Der Automodus ist zunächst aus. Der Benutzer gibt bei Bedarf einen exakten Ursprung für diese Sitzung frei. Wechsel von Identität und Programmende verwerfen die Freigabe. Jede Auslieferung prüft per lokalem Empfangsserver Datenumfang, Positiv- und Negativfälle. Ein geschäftlicher Betreiber erfasst den tatsächlichen Empfänger, Datenkategorien, Zweck, Zugriffsberechtigte, Aufbewahrungs- und Löschfristen sowie die Freigabeentscheidung in seiner Datenschutzbewertung. Für einen Einsatz mit vertraulichen Seiten sind Transport, Berechtigungen und verbleibende Risiken gesondert zu beurteilen. Das Entfernen einer Freigabe wirkt auf künftige Sendungen.

## Änderungsprüfung für Version 0.5.1

Die Medienerkennung liest innerhalb des geöffneten Instagram- oder Facebook-Dokuments Angaben zur Wiedergabe. Begrenzt verarbeitet werden Titel, Beitragskennungen, Medienadressen und Wiedergabelisten aus der Seite und ihren bereits empfangenen Antworten. Die daraus gebildeten Einträge leben im Arbeitsspeicher des Tabs. Der Identitätswechsel verwirft die Daten und beendet laufende Transfers.

Ein Speicherauftrag ruft Bild und Ton über denselben Sitzungs- und Proxykontext ab. Die Plattform oder ihr Medienserver sieht diese zusätzlichen Abrufe. Die WebM-Alternative erfasst die Ausgabe des ausgewählten Videoelements. Die Funktion benötigt weder einen weiteren Empfänger noch Mikrofonrechte. Die vom Benutzer gewählte Zieldatei bleibt nach Sitzungsende auf dem Gerät. Ein Betrieb mit personenbezogenen Videos berücksichtigt Speicherort, Zugriff, Löschfristen und Backups der exportierten Dateien in seiner Datenschutzbewertung.


## Version 0.5.5

Geeignete Cookies besuchter HTTPS-Websites werden verschlüsselt wiederhergestellt, einschließlich Sitzungscookies. Partitionierte, abgelaufene und als unsicher erkannte Cookies werden nicht übernommen. Eine neue Identität verwirft gespeicherte Cookies, auch bei gesperrtem Profil spätestens beim nächsten Entsperren. Wiederhergestellte Cookies ermöglichen dem Dienst die Wiedererkennung. Zertifikatsausnahmen erfordern eine ausdrückliche Bestätigung, werden nicht dauerhaft gespeichert und deaktivieren die Passwortverwaltung auf dem betroffenen Host. Bei solchen Verbindungen sind auch Sitzungscookies gefährdet.
