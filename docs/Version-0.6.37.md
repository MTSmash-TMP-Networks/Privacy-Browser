# TMP Networks Search — Privacy Browser 0.6.37 (Entwicklung)

## Funktionen

- TMP-Scraper-Menü: bestehender Serverversand, alternativ Seite oder gesammeltes Profil lokal indexieren. Beide Ziele nutzen den bestehenden bereinigten Capture-Pfad. Kompakt-Automodus je Origin wahlweise lokal oder Server, niemals gleichzeitig. Beim Identitätswechsel werden die automatischen Freigaben gelöscht. Keine stillschweigende Migration oder Übertragung.
- Werkzeuge > Eigene Suchmaschine: lokale Volltextsuche, Bild-, Video- und Linkverweise, Relevanz oder Datum, 25 Treffer pro Seite, Offline-Text und manueller HTML-Export. Die Suche lädt keine externen Medien. Visuelle Snapshots können bereits geladene eingebettete Bilddaten enthalten. Keine automatische Medien-Nachladung.
- Dauerhaftes separates Verzeichnis `PrivacyBrowser/Search` neben dem Vault, nicht in der flüchtigen Browsersitzung. Der Index ist **nicht verschlüsselt**; Benutzer entscheiden ausdrücklich, welche Inhalte dauerhaft gespeichert werden. Löschen entfernt den Eintrag und nicht mehr referenzierte Archive logisch; keine Zusage sicherer physischer Löschung aus WAL/Backups. Kein Zugriff auf Passworttresor oder Cookies.
- FTS5 (Unicode-Tokenizer, gewichtetes BM25, gebundene Parameter, begrenzte Präfixsuche), WAL, einzelne Worker-Schnittstelle, atomare Transaktionen, externe FTS-Inhaltstabellen mit korrektem Delete-/Insert-Trigger, eindeutige URLs, viele-zu-viele Medienzuordnung je Seite, SHA-256 deduplizierte gzip-Archive außerhalb der Suchresultate. Maximal 100.000 Seiten, 2 Mi Zeichen Seitentext, 2 GiB komprimierte Archivdaten; kein Versprechen über gesamte DB-Dateigröße oder gemessene Leistung bei großen Datenmengen. Der Browser bleibt unabhängig von Python, Flask, Selenium und einer zusätzlichen installierten DB.

## Freigabe

In der Suchmaschine einzelne Webseiteneinträge prüfen und ausdrücklich freigeben. Eine eigene veröffentlichte FTS-Tabelle enthält nur bestätigte Titel, HTTPS-URLs ohne Query und maximal 420 Zeichen Textauszug. Kein Volltext aus privaten Einträgen, keine HTML-Archive, keine Medien, keine Passwörter. Erneute Erfassung widerruft die alte Freigabe. Die Suche im externen Browser durchsucht ausschließlich diese freigegebenen Metadaten.

Freigabedienst ausdrücklich starten (Default 127.0.0.1:8766, alternativ vorhandene private RFC1918 IPv4-Adresse und ein gewählter Port). Geheimen Link an berechtigte Personen weitergeben. Bei Neustart des Dienstes wird der Link neu generiert. Dienst bleibt beim Browserstart aus und läuft nur während des geöffneten Browsers. GET-only, begrenzte Anfragen und Verbindungen, feste Host-Prüfung, kein CORS, keine externen Ressourcen, Textescaping, keine Verwaltungs-/Indexierungs-API von außen. Read-only JSON unter dem Freigabepfad `api/search?q=...`.

LAN ist unverschlüsseltes HTTP, daher nur in vertrauenswürdigen Netzen nutzen. Für Internetfreigabe TLS-Reverse-Proxy auf dem selben Rechner bzw. einem abgesicherten Gateway konfigurieren. Beispiel (Nginx, bei lokalem Proxy und Bindung an Loopback):

```nginx
location / {
    proxy_pass http://127.0.0.1:8766;
    proxy_set_header Host 127.0.0.1:8766;
    access_log off;
}
```

TLS-Zertifikat, Domain, Firewall und Zugriffsschutz sind vom Betreiber einzurichten. Der Linkpfad muss unverändert weitergeleitet werden. Geheimen Link nicht in Logs oder unverschlüsselt im Internet verteilen. Kein automatisches Portforwarding, keine Cloudregistrierung.

## Abgrenzung zur bestehenden Serverarchitektur

Der bereitgestellte Python-Server besitzt bereits WAL, FTS5, Wartungs-Backfills, Queue, Such- und Medienendpunkte. Die neue Browserimplementierung ersetzt **nicht** das produktive Server-Backend oder dessen bestehende Datenbank. Das bestehende fünfteilige /api/index_full-Format bleibt kompatibel. Der Server bestätigt bisher Queue-Annahme, nicht garantiert abgeschlossenen DB-Commit; sein Medienpfad kann große Binärdaten in derselben SQLite-Datei halten und die Suche liest zum Teil vollständige Seitentexte. Eine Servermigration sollte getrennt auf einer Kopie der realen DB erfolgen (Schema-/FTS-Integritätscheck, Batches, Storage- und Performancevergleich, persistente Jobs und Quittung nach Commit). Keine 1,5-TB-Datenmigration ohne echte DB und Backup. Der hochgeladene Python-Quellcode wurde nicht in das öffentliche Repository kopiert. Kein vollständiger Python-Markdownexport, keine automatische Link-Tiefencrawl-Engine und keine Peer-Registrierung in dieser ersten lokalen Integration.

## Prüfung

Neue Node-Tests für FTS-Updates, Archive, Referenzen, Persistenz, Veröffentlichungsgrenzen, HTTP-Zugriff und Widerruf sowie native Electron-Regressionstests für lokale Erfassung ohne Serverversand, SQLite-Worker und die Suchoberfläche. Native Plattformtests und visuelle Kontrolle noch ausstehend.
