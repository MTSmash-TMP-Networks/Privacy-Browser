# 0.5.9 – Erweitertes Autofill

Die Speichererkennung aus 0.5.8 bleibt unverändert. Das automatische und manuelle Ausfüllen nutzt jetzt Feldbeschriftungen, Platzhalter, ARIA-Labels, Kundennummern, schreibgeschützte Kontofelder und eindeutig markierte versteckte Benutzernamen. Offene Shadow-DOM-Formulare und zusätzliche unsichtbare Passwort-Honeypots werden unterstützt; neue/Bestätigungspasswörter und OTP bleiben ausgeschlossen.

Bei Anmeldungen in mehreren Schritten kann zunächst die Benutzerkennung ausgefüllt werden, ohne das Passwort an den Renderer zu übermitteln. Das Passwort wird erst bei erkanntem passenden Passwortfeld eingefügt. Bei mehreren gespeicherten Konten muss die vorhandene Kennung eindeutig passen; andernfalls bleibt die manuelle Auswahl erforderlich. Nach dem Aktivieren folgen begrenzte erneute Prüfungen für dynamische Formulare. Kein automatisches Absenden.

Exakte HTTPS-Origin, Zertifikatsprüfung, sichere Formularziele, aktiver Tab und entsperrtes Profil sind weiter Pflicht. Cross-Origin-Frames, abweichende Formularziele, geschlossene Shadow Roots und Passkeys sind nicht allgemein unterstützt. Kein Live-Test auf WEB.DE oder Facebook. Bei weiterhin fehlendem Autofill bitte die Login-Diagnose auf der Anmeldeseite vor der Anmeldung ausführen.
