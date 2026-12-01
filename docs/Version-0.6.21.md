# Privacy Browser 0.6.21

## Adressleiste
- Lokale Vorschläge aus der aktuellen Chronik und, wenn das persönliche Profil entsperrt ist, aus gespeicherter Chronik und Lesezeichen. Suche nach Domain, URL und Seitentitel. Maximal sechs Ergebnisse, Dubletten zusammengeführt. Keine Netzabfrage, kein DNS-Prefetch und kein automatisches Navigieren beim Tippen.
- Passende bekannte Adressen können direkt im Eingabefeld ergänzt werden. Pfeiltasten wählen einen Vorschlag; Enter oder Mausklick öffnet ihn, Tab oder Pfeil rechts übernimmt eine markierte Ergänzung, Escape schließt die Liste. Löschen und Identitätswechsel respektieren die bisherige Chroniklogik. URLs mit erkannten sensitiven Parametern sind ausgeschlossen; Query-/Fragmentwerte werden nicht inline ergänzt.
- Chronik bleibt standardmäßig temporär. Dauerhafte Vorschläge setzen die bisherige verschlüsselte Chronikspeicherung bzw. gespeicherte Lesezeichen und ein entsperrtes Profil voraus. Der Dropdown-Bereich erweitert vorübergehend die Browser-Chrome-Höhe, weil Webseiten in einer separaten nativen WebContentsView liegen.

## Login-PIN
- Die Domain-Sonderliste aus 0.6.20 entfällt. Auf allen exakt passenden HTTPS-Ursprüngen erkennt der Passwortmanager eindeutig gekennzeichnete wiederverwendbare Anmelde-/Banking-PINs oder maskierte PIN-Felder mit current-password-Hinweis, einem erkannten Anmeldebutton und eindeutig zugeordnetem Konto. Eine nur als PIN bezeichnete Eingabe ohne weiteren Anmeldehinweis bleibt gesperrt.
- TAN, OTP, Karten-, Transaktions- und temporäre PINs, Änderungen, fremde Formularziele, mehrdeutige Konten und Zertifikatsausnahmen bleiben ausgeschlossen. Autofill nur bei übereinstimmendem Konto; kein automatisches Absenden. Speicherung nach Bestätigung im verschlüsselten lokalen Profil.
- Tests: lokale Rangfolge, URL-Filter, native Chrome-Oberfläche, Profil-Lock/History-Clear, synthetische Login-PIN-Formulare verschiedener Anbieter. Keine Prüfung realer Bankkonten. Plattform-CI und praktische Bedienung stehen aus.

## CI-Korrektur vor der Veröffentlichung

Das neue interne Skript `address.js` muss auch in der expliziten Ressourcenliste des isolierten `privacy-ui`-Protokolls stehen. Die Freigabe wurde ergänzt; alle übrigen Netzwerk- und CSP-Sperren bleiben unverändert. Ein neuer Regressionstest prüft die in `index.html` eingebundenen Dateien gegen die Ressourcenliste. Der Desktop-Test prüft zusätzlich schon beim Start, dass die Adressleisten-Komponente geladen wurde.
