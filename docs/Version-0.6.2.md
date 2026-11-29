# Version 0.6.2 – visuelle Webseitenkopie und Release-Ablauf

## TMP Scraper Sender

Im Spinnensymbol **Seite als visuelle Kopie senden …** auswählen. Die Kopie friert berechnete CSS-Eigenschaften ein, erhält Grid/Flexbox, Farben, Abstände, Texte und viele SVG-Elemente. Bereits im Hauptframe geladene Rasterbilder werden nach Möglichkeit direkt als Data-URLs in das HTML eingebettet. Der Empfänger erhält weiterhin die fünf Felder `url`, `html_content`, `text_content`, `image_urls` und `video_urls`. Die Anzahl eingebetteter und fehlender Ressourcen wird im Menü angezeigt.

Es handelt sich um eine statische visuelle Annäherung, nicht um eine interaktive, pixelgenaue Spiegelung. Externe Schriftdateien, nicht geladene oder zu große Bilder, eingebettete Frames, Canvas, offene/geschlossene Shadow-DOM-Inhalte und laufende Videos können fehlen. Die Kopie enthält keine aktiven Seitenskripte und keine Formularwerte. Nur öffentlich sichtbare, nicht vertrauliche Seiten senden: Der bisherige HTTP-Empfänger ist unverschlüsselt. Die visuelle Kopie muss manuell bestätigt werden; kompakter Versand und kompakter Automodus bleiben verfügbar. Die echte Indexierungs-API muss die eingebetteten Bilder und CSS unverändert speichern und in einer isolierten, skriptfreien Darstellung ausliefern. Das wurde noch nicht an der produktiven API verifiziert.

## GitHub-Veröffentlichung

Der öffentliche Release-Kanal ist `MTSmash-TMP-Networks/Privacy-Browser`. Das Skript `tools/github_release.py` überträgt den vollständigen Quellcode, startet den GitHub-Actions-Build für Windows x64, Linux x64, macOS Intel und Apple Silicon, wartet auf dessen Erfolg und lädt die vier Pakete herunter. Der Betreiber bestätigt die Veröffentlichung, signiert das Manifest lokal und lädt die Dateien als Entwurf hoch. Erst nach Kontrolle der hochgeladenen Dateien wird der Entwurf zum stabilen Release. Der private Schlüssel bleibt auf dem Betreiberrechner. Keine CI-Secrets erforderlich.

Voraussetzungen: Python 3.10+, Git, OpenSSL, GitHub CLI, GitHub-Actions-Freigabe und Schreibrechte inklusive Workflow-Dateien. Auf macOS mit Homebrew:

```sh
brew install gh
# Einmalig, falls noch nicht authentifiziert:
gh auth login --hostname github.com --git-protocol https --web --scopes workflow
# Wenn vorhandene Anmeldung nicht für Workflow-Dateien ausreicht:
# gh auth refresh --hostname github.com --scopes workflow
python3 tools/github_release.py
```

`python3 tools/github_release.py --source-only` lädt nur den Quellcode hoch. Der Build ist absichtlich manuell auslösbar, damit unkontrollierte Commits keine Releases erzeugen. Bei einem fehlgeschlagenen Build oder Upload wird nichts als Live-Release freigegeben; ggf. bleibt ein Entwurf zurück. Existierende Releases und Schlüssel werden nicht überschrieben. Die Pakete besitzen eine vom Browser überprüfbare Release-Signatur; Apple Developer ID/Notarisierung und Windows Authenticode sind davon unabhängig und benötigen eigene Zertifikate.

Nach erfolgreichem Release: Im installierten Browser ab 0.6.1 unter **Hilfe → Update-Schlüssel einrichten** die lokale Datei `~/.privacy-browser-release-keys/publisher-public.pem` importieren und Fingerabdruck unabhängig kontrollieren. Danach **Nach Updates suchen** auswählen. Den privaten Schlüssel sicher offline sichern und niemals in das Repository, in einen Chat oder in GitHub Actions kopieren.

Die lokalen Snapshot-Tests prüfen reale Chromium-DOM-Erfassung und Offline-Wiedergabe, jedoch simulierte Cache-Antworten. Der vierplattformige CI-Build und die produktive GitHub-Release-Veröffentlichung wurden hier noch nicht ausgeführt.
