# Privacy Browser 0.5.2 – Facebook-Videoerkennung

## Anlass

Bei der Wiedergabe eines Facebook-Reels in 0.5.1 erschien kein Download-Eintrag. Der Quellcode kann Quellen in verschachtelten Video-Delivery-Objekten übersehen oder sie unter der internen ID eines Delivery-Wrappers statt der ID des Reels einordnen. Auch nachträglich gelieferte GraphQL-Daten und Antworten ohne `frameId` waren problematisch. Die genaue Ursache auf dem Live-Reel ist ohne Browser-Netzwerkdiagnose nicht bestätigt.

## Änderungen

- Facebook-Delivery-Strukturen werden rekursiv mit der zugehörigen Video-ID, Titel, Dauer und Toninformation ausgewertet. Empfehlungen mit anderen IDs werden nicht dem Reel zugeordnet.
- JSON-kodierte Relay-Payloads und mehrzeilige Multipart-GraphQL-Antworten werden begrenzt und ohne Ausführung von Seitenskript ausgewertet. Der Grenzwert für Metadaten entspricht dem vorhandenen 8-MiB-CDP-Antwortpuffer. Nur freigegebene HTTPS-Provider-Hosts bleiben zulässig.
- Fehlende Antwort-Frame-IDs werden über zuvor beobachtete Anfragen zugeordnet; der aktuelle Framebaum dient als Rückfall, wenn das Frame-Ereignis noch fehlt.
- Offene Shadow Roots werden bei der Videosuche berücksichtigt. Aktive, sichtbare Player werden bevorzugt. Nicht bereite Social-Media-Player werden nicht als speicherbare Wiedergabe ausgegeben; veraltete Player werden entfernt.
- Solange die Downloadliste leer ist, prüft der geöffnete Bereich automatisch alle 2,5 Sekunden erneut. Manuelle Suche bleibt möglich.
- MP4-DASH-/HLS-Verarbeitung, Zusammenführen von Bild und Ton, lokale WebM-Wiedergabeaufnahme für geeignete Player, DRM-Ausschluss und die bestehende Netzwerksicherheitsarchitektur bleiben erhalten. Keine neuen Fremddienste, keine Passwort-/Cookie-Exporte und keine Erweiterung der Seitenberechtigungen.

## Prüfen und starten

```sh
python3 tools/build.py --engine chromium --test --out out-chromium
python3 tools/electron_runtime.py --download
python3 desktop/chromium.py
```

Für die gepinnte Electron-Version kann alternativ ein bereits bereitgestelltes, geprüftes Archiv installiert werden. Plattformpakete werden mit `packaging/release.py` nach `docs/Build.md` gebaut. Die alten 0.5.1-Installer, Prüfsummen und Offline-Refresh-Werkzeuge sind keine Freigabe von 0.5.2.

## Testgrenzen

Der Chromium-Quellcode-Build mit `--test` ist erfolgreich: C++-Regelkern und Erweiterungs-Pruefgates bestanden; 46 Node.js-Tests und 12 Python-Tests bestanden. Die neu hinzugefügten lokalen Regressionstests modellieren verschachtelte Delivery-Objekte, Multipart/Relay-Daten, DRM, fehlende Antwort-Frame-ID und einen erst später spielbereiten Player. Die lokale HTTPS-Electron-Integration wurde um einen verschachtelten Facebook-Fixture und die automatische Aktualisierung ergänzt. Der vollständige Electron-Laufzeittest und ein tatsächlicher Abruf des Facebook-Reels wurden in dieser Umgebung nicht ausgeführt. Es wurden keine neuen Installer erstellt. Abgelaufene oder nicht zugängliche Medienquellen können weiterhin nicht gespeichert werden; DRM wird nicht umgangen.
