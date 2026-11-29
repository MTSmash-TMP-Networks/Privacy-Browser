# Privacy Browser 0.5.3 – Automatische Passwortverwaltung

- Gemeinsame Formularprüfung in isoliertem Preload und Ausfüllwelt; klassische Submit-Ereignisse sowie vertrauenswürdige Klicks auf Anmelde-/Submit-Schaltflächen und Eingabetaste werden berücksichtigt. Kein automatisches Übermitteln einer Anmeldung.
- Sichtbare Speicherabfrage in der Browserleiste mit Ursprung und Benutzername; vorhandene unveränderte Logins erzeugen keine erneute Abfrage. Geänderte Passwörter werden erst nach Bestätigung aktualisiert. Kandidaten sind tabgebunden, kurzlebig und werden beim Sperren gelöscht.
- Nach dem Entsperren automatische Erkennung von Anmeldefeldern, auch wenn sie nachträglich geladen werden. Bei genau einem passenden Konto werden leere Felder ausgefüllt; bereits eingegebene abweichende Benutzernamen und Passwörter bleiben erhalten. Mehrere Konten werden nicht automatisch ausgewählt. Kein erneutes Ausfüllen eines bereits automatisch behandelten Passwortfeldes.
- Einstellungen für automatisches Ausfüllen und Speicherabfragen separat im verschlüsselten Profil. Bestehende Profile und Logins bleiben kompatibel. Kein Server, kein Cloud-Sync, keine Änderung des Masterpassworts oder Verschlüsselungsformats.
- Nur oberstes Dokument, exakter HTTPS-Ursprung einschließlich Port; keine Registrierung/Passwortbestätigung, keine fremden Formularziele, keine iframe-Anmeldungen. Die Erkennung ist heuristisch; mehrstufige, Shadow-DOM- und ungewöhnliche Login-Oberflächen können manuelles Speichern/Ausfüllen erfordern. Ein Passwort wird an die passende Website übertragen, sobald das Feld gefüllt ist; das ist keine Garantie dafür, dass diese Website vertrauenswürdig ist. Die Abfrage bestätigt nicht den Erfolg der Anmeldung.
- Die Video-Downloader-Änderungen aus 0.5.2 bleiben erhalten.

Zum Starten und Bauen siehe Build.md. Die Offline-Aktualisierung kann wie bisher aus den bekannten Original-Installern 0.5.0 und 0.5.1 erzeugt werden; die lokal erzeugten Installer von 0.5.2 haben keine hier bekannten vollständigen SHA-256-Prüfsummen.

## Pruefstand

Der C++-Regelkern, alle 52 JavaScript-Tests (davon sechs neue Passwort-Regressionsgruppen mit simuliertem DOM/IPC) und 12 Python-Tests bestanden. Der separate reale Chromium-DOM-Test konnte in der Ausfuehrungsumgebung nicht innerhalb des Zeitlimits abgeschlossen werden. Die vollstaendige Electron-Laufzeit, reale Webseiten und die Original-Plattforminstaller sind daher noch nicht praktisch bestaetigt. Die sechs Offline-Installer-Fixture-Tests bestanden. Es wurde kein Passwort oder echtes Benutzerprofil fuer die Tests verwendet.
