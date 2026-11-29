# Version 0.6.1 – GitHub-Update-Kanal

Einmalig den Offline-Installer 0.6.1 installieren. Unter Hilfe > Update-Schlüssel einrichten den unabhängig verifizierten öffentlichen Schlüssel importieren. Automatische Prüfung ist optional; sie erfolgt direkt über HTTPS, nicht über den Surf-Proxy. Der Browser lädt nur signierte Releases mit höherer Versionsnummer. Nach Bestätigung wird der passende geprüfte Systeminstaller geöffnet. macOS und Linux können eine Systembestätigung benötigen. Es findet kein binärer Delta-Patch statt; der Installer aktualisiert die vorhandene Installation ohne vorherige Deinstallation.

## Herausgeber

1. Auf einem vertrauenswürdigen Rechner mit Python und OpenSSL einmal `python3 tools/publish_update.py keygen` ausführen. Den privaten Schlüssel außerhalb des Repositorys sichern; ausschließlich die öffentliche PEM-Datei und deren unabhängig verifizierten Fingerabdruck verteilen.
2. Die vollständigen Installer bauen und auf den Zielsystemen prüfen. Die Versionsnummer muss größer als die bereits installierte Version sein. GitHub-Releases müssen den Tag vX.Y.Z verwenden.
3. `python3 tools/publish_update.py release 0.6.2 dist/Privacy-Browser-0.6.2-* --output release-manifest` erstellt das signierte Manifest. Nur die geprüften Installer angeben. Die Installer und `release-manifest/Privacy-Browser-update.json` unverändert in ein stabiles Release hochladen. Alternativ mit installiertem, authentifiziertem GitHub CLI `--upload` hinzufügen. Vorher Quellstand und Tag prüfen.

Der lokale Test nutzt synthetische Installer. Echte GitHub-Releases, Plattforminstallation und Betriebssystemsignierung sind noch nicht getestet. Ohne Schlüssel bleibt der Kanal deaktiviert. Keine privaten Schlüssel oder Profile ins Repository hochladen.
