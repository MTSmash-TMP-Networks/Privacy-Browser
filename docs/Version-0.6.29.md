# Privacy Browser 0.6.29 (Entwicklung)

- Mehrstufige Anmeldungen: eindeutig lokal zugeordnete Weiter-/Next-Schaltflächen auch außerhalb des Formulars erfassen die Benutzerkennung oder das Passwort. Weiterhin nur echte Nutzeraktionen, kein Auslesen beliebiger Seiteninhalte.
- Eindeutige, per CSS verborgene Kontofelder mit explizitem autocomplete=username sind wie native hidden-Kontohinweise lesbar, niemals beschreibbar. Widersprüchliche Kontohinweise verhindern die Zuordnung.
- Schlichte JS-Anmeldekarten mit eindeutiger lokaler Login-Kennung oder gleichursprünglichem Login-Formularziel erkennen auch einen einzelnen neutral beschrifteten Button, etwa OK. Beliebige Seitenbuttons, Passwortwechsel, Einmalcodes und mehrdeutige Formulare bleiben ausgeschlossen.
- Zusätzliche isolierte Regressionstests und native lokale HTTPS-Fixtures mit externem Next-Button, dokumentübergreifendem Benutzername-Passwort-Ablauf und formularfreier Login-Karte. Nur synthetische Zugangsdaten.

Die reale Google-Anmeldeseite und das EVA-Frontend sind nicht mit echten Konten reproduziert. Die Änderungen beheben identifizierte generische Erkennungslücken. Keine Aufhebung von HTTPS, Zertifikatsprüfung, Hauptframe- und Tab-Bindung, Origin-Grenzen, Profilentsperrung oder expliziter Speicherbestätigung. Google OAuth in eingebetteten Browsern und Logins in fremden Frames werden nicht erzwungen. Version und Release bleiben bis zur Prüfung unverändert.
