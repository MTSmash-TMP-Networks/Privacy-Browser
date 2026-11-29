# Privacy Browser 0.5.6 – Login-Erkennung

- Separate, flexiblere Speichererkennung für klassische und JavaScript-basierte Login-Formulare. Berücksichtigt Feldtyp, Autocomplete, Namen, ID, Platzhalter, Labels und ARIA-Beschriftungen, auch für Kundennummern und Telefonnummern.
- Erkennt echte Klicks auf Login-Steuerelemente, Enter und Formular-Submit. Bei offenen Shadow-DOM-Komponenten können zusammengesetzte Klick- und Tastaturereignisse ausgewertet werden.
- Mehrstufige Anmeldungen: Benutzerkennung kurzzeitig im Arbeitsspeicher, nur im selben Tab und exakt selben HTTPS-Ursprung (maximal zwei Minuten). Bei erfolgreicher Zuordnung kurze Deduplikationsfrist für Klick plus Submit. Kein Speichern von Benutzernamen allein.
- Registrierung, Passwortwechsel, OTP/PIN, unsichtbare Passwortfelder und mehrdeutige Formulare werden nach Möglichkeit ausgeschlossen. Keine Erfassung im Iframe, bei HTTP, Zertifikatsausnahme, gesperrtem Profil oder deaktivierter Speicherabfrage. Keine Übermittlung an einen externen Dienst.
- Das bisherige strenge Autofill, die verschlüsselten Website-Sitzungen und Zertifikatsausnahmen bleiben erhalten.

Die Erkennung erfolgt bei einem Anmeldeversuch, nicht erst nach einer serverseitigen Erfolgsbestätigung. Eine manuelle Speicherfunktion bleibt verfügbar. Ungewöhnliche, geschlossene Shadow-DOM-, eingebettete oder ursprungsübergreifende Anmeldeflüsse können weiterhin manuelle Eingaben erfordern.
