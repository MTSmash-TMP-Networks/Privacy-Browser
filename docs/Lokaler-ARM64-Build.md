# Lokaler ARM64-Build als Alternative zum gehosteten Runner

Voraussetzungen: nativer Apple-Silicon-Mac, Xcode Command Line Tools, Node 24, Python ab 3.11 (3.12 empfohlen), git und authentifiziertes gh mit Schreibberechtigung am Repository. Keine Self-Hosted-Runner-Registrierung, keine neuen Secrets. Keine automatische Installation oder Veröffentlichung.

Im eigenen lokalen Checkout von main:

```bash
git pull --ff-only
OUT="$HOME/Downloads/Privacy-Browser-ARM64-$(date +%Y%m%d-%H%M%S)"
python3 tools/local_arm64.py build --output "$OUT" &&
python3 tools/local_arm64.py upload --output "$OUT"
```

Der Builder klont main in ein frisches temporäres Verzeichnis, prüft die exakte Commit-ID, führt alle lokalen Prüfungen aus und erstellt das native Paket. Er verwirft den temporären Checkout; Paket, Receipt und Log bleiben im angegebenen neuen Output-Verzeichnis. Das Log bleibt lokal und wird nicht hochgeladen. Die Receipt enthält die Prüfschritte, Toolchain, Commit-ID, Version, gepinnten Electron-Hash, Installergröße und Hash sowie Log-Hash. Nach ausdrücklicher Bestätigung lädt upload ausschließlich Paket und Receipt in einen getrennten Draft hoch. Der Draft darf **nie veröffentlicht** werden. Kein stabiler Release-Tag wird angelegt, kein privater Schlüssel übertragen.

```bash
REPO=MTSmash-TMP-Networks/Privacy-Browser
LOCAL=$(cat "$OUT/handoff.txt")
gh workflow run check.yml --repo "$REPO" --ref main -f local_arm64="$LOCAL"
```

Den neu erstellten Browser-Check vollständig abwarten. Der lokale ARM64-Slot importiert die beiden fixierten Dateien auf einem normalen Ubuntu-Runner. Alle sonstigen Browser-Tests bleiben aktiv. Der automatische Check des Pushs kann weiterhin auf einen gehosteten ARM64-Runner warten; den alten wartenden Lauf erst nach eindeutiger Identifikation abbrechen. Die Vorprüfung verlangt den neuesten erfolgreichen Check desselben Commits.

```bash
gh workflow run publish-stable.yml --repo "$REPO" --ref main \
  -f version=0.6.25 -f mode=publish -f local_arm64="$LOCAL"
```

Der Release baut die drei anderen Plattformen wie bisher. Der ARM64-Slot lädt den lokalen Installer aus dem Draft, prüft SHA-256, Größe, Format, Version, Commit, Runtime und Receipt. Nur das Paket wird als release-darwin-arm64 im aktuellen Run hochgeladen. Die reguläre Vier-Artefakt-Prüfung prüft zusätzlich den lokalen Installer-Hash vor und nach manueller Freigabe. Die Verify-Zusammenfassung nennt die Herkunft und beide Hashes. Erst nach eigener Prüfung des lokalen Logs und der Summary production-release freigeben. Die Signierungsphase führt keinen lokalen Installer aus und verwendet ausschließlich den bestehenden Update-Schlüssel.

Vertrauensgrenze: Die Prüfresultate werden vom Betreiber bestätigt, nicht von GitHub unabhängig attestiert. Ein kompromittierter lokaler Mac oder ein absichtlich verfälschter Receipt ist nicht durch einen Hash allein erkennbar. Deshalb nur auf dem eigenen vertrauenswürdigen Mac bauen, Source und Log prüfen und niemals fremde lokale Pakete übernehmen. Der Build-Token bleibt contents:read; sollte GitHub den Zugriff auf einen unveröffentlichten Entwurf mit diesem Token verweigern, bricht der Import ab. Keine automatische öffentliche Zwischenveröffentlichung oder Rechteerweiterung. Der normale gehostete Modus bleibt unverändert verfügbar (local_arm64 weglassen). Nach erfolgreichem stabilen Release kann der separate lokale Draft manuell gelöscht werden; niemals den stabilen Release löschen.

Bei einem neuen Commit müssen Paket und Receipt neu gebaut werden. Bei einem fehlgeschlagenen Publish-Run einen neuen Workflow mit derselben gepinnten Übergabe starten, niemals einen genehmigten Lauf erneut ausführen. Die Version in publish-stable muss der jeweiligen Quellversion entsprechen.
