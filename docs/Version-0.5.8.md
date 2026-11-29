# 0.5.8 – Login-Lebenszyklus

Die Erkennung von Speicherkandidaten orientiert sich an den Konzepten der Firefox- und Chromium-Passwortmanager. Der Code ist eine eigene Implementierung für Electron, kein Port der nativen Passwortmanager.

- Vertrauenswürdige Änderungen am sichtbaren Passwortfeld aktivieren eine lokale, formularbezogene Beobachtung. Beim Tippen werden keine Passwörter per IPC verschickt.
- Eine passende Interaktion mit einem benachbarten oder zugehörigen Anmelde-Steuerelement kann unabhängig vom Button-Text einen vorläufigen Kandidaten erzeugen. Dieser bleibt maximal 15 Sekunden im Hauptprozess und wird bei Navigation oder Entfernen des Passwortfelds als Speicherabfrage angeboten; kein Nachweis des tatsächlichen Anmeldeerfolgs.
- Explizite Bestätigung bleibt erforderlich. Herkunft, Profil, aktiver Tab, Zertifikatsprüfung, Formularziele und Ausschluss von OTP/Registrierung werden nicht gelockert.
- Sammlung > Passwörter > Login-Diagnose: Bericht aus Origin und reinen Zählwerten (Formulare, sichtbare/versteckte Passwortfelder, Eingabetypen, offene Shadow Roots, eingebettete Frames, Kategorien der Formularziele). Keine Eingabewerte, Feldnamen, HTML, Cookies oder URL-Parameter. Keine automatische Übertragung.

Quellen: https://searchfox.org/firefox-main/source/toolkit/components/passwordmgr/LoginManagerChild.sys.mjs ; https://searchfox.org/firefox-main/source/toolkit/components/passwordmgr/LoginRecipes.sys.mjs ; https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/password_manager/

Grenzen: Kein vollständiger nativer Passwortmanager. Cross-Origin-Frames, Cross-Origin-Formularziele, geschlossene Shadow Roots und Passkeys sind nicht allgemein unterstützt. Live-Login bei WEB.DE nicht verifiziert. Bei weiterem Fehler bitte auf der Anmeldeseite vor dem Absenden die Login-Diagnose öffnen und den Bericht kopieren. Die bestehende manuelle Speicherung bleibt verfügbar.
