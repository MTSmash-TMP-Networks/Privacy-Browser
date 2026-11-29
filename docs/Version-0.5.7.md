# Privacy Browser 0.5.7 – robuste Login-Speicherung

- Erkennung anhand von Formzugehörigkeit und eindeutiger Feldstruktur zusätzlich zu bekannten Beschriftungen. Unterstützt Bild-Submit, externe eindeutig beschriftete Login-Buttons, explizite versteckte Benutzerkennungen und ARIA-Beschriftungen.
- Verzögerte Submit-Ereignisse nach vertrauenswürdiger Aktion am selben Formular (höchstens fünf Sekunden). Keine Eingabeüberwachung, keine Netzwerk-Erfassung von Anmeldedaten.
- Speicherangebot bleibt nach Weiterleitung im selben Tab für den ursprünglichen HTTPS-Ursprung erhalten. Erst Bestätigung schreibt ins verschlüsselte Profil.
- Schlüssel-Symbol bei entsperrtem Profil und sicherer HTTPS-Seite sichtbar; manuelle Formularübernahme mit Bestätigung sowie manuelle Eingabe möglich.
- Exakte Origin-Bindung, Ausschluss von Zertifikatsausnahmen, OTP/PIN, Neupasswörtern und mehrdeutigen Formularen bleiben erhalten. Kein automatisches Ausfüllen fremder Domains.

## Recherche und Grenzen

Chromium PasswordManager unterscheidet klassische Formular-Absendung, Navigation, dynamische Formularentfernung und weitere Submission-Signale. Mozilla dokumentiert auch JavaScript-basierte Anmeldungen ohne klassisches Submit. MDN dokumentiert passende Autocomplete-Hinweise, auch versteckte Benutzerkennung. Diese Version baut ausgewählte sichere Erkennungsfälle nach; sie übernimmt nicht den vollständigen Chromium PasswordManager.

- https://chromium.googlesource.com/chromium/src/+/HEAD/components/password_manager/core/browser/password_manager.h
- https://bugzilla.mozilla.org/show_bug.cgi?id=1166947
- https://developer.mozilla.org/de/docs/Web/Security/Authentication/Passwords

WEB.DE: Der konkrete personalisierte OAuth-Login wurde nicht live getestet. Origin-übergreifende Form-POSTs, Iframes, geschlossene Shadow-DOM-Komponenten, Passkeys, HTTP-Authentifizierung und rein serverseitige Erfolgsbestätigung sind nicht allgemein gelöst. Die manuelle Übernahme ist als Fallback vorgesehen; vor Absenden der Anmeldung auslösen. Bei nicht eindeutigem Formular Login manuell eintragen.
