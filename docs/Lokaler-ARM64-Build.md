# Lokaler ARM64-Build als Alternative zum gehosteten Runner

Voraussetzungen: nativer Apple-Silicon-Mac, Xcode Command Line Tools, Node 24, Python ab 3.11 (3.12 empfohlen), git und authentifiziertes gh mit Schreibberechtigung am Repository. Keine Self-Hosted-Runner-Registrierung, keine neuen Secrets. Keine automatische Installation oder Veröffentlichung.

Im eigenen lokalen Checkout von main:

```bash
git pull --ff-only
OUT="$HOME/Downloads/Privacy-Browser-ARM64-$(date +%Y%m%d-%H%M%S)"
python3 tools/local_arm64.py build --output "$OUT" &&
python3 tools/local_arm64.py upload --output "$OUT" &&
python3 tools/local_arm64.py import-run --output "$OUT"
```

Der Builder klont main in ein frisches temporäres Verzeichnis, prüft die exakte Commit-ID, führt alle lokalen Prüfungen aus und erstellt das native Paket. Er verwirft den temporären Checkout; Paket, Receipt und Log bleiben im angegebenen neuen Output-Verzeichnis. Das Log bleibt lokal und wird nicht hochgeladen. Die Receipt enthält die Prüfschritte, Toolchain, Commit-ID, Version, gepinnten Electron-Hash, Installergröße und Hash sowie Log-Hash. Nach ausdrücklicher Bestätigung lädt upload ausschließlich Paket und Receipt in einen getrennten Draft hoch. Der Draft darf **nie veröffentlicht** werden. Kein stabiler Release-Tag wird angelegt, kein privater Schlüssel übertragen.

Der dritte Befehl startet den einmaligen dedizierten Import-Workflow auf Ubuntu und beobachtet ihn im Terminal. Da GitHub unveröffentlichte Entwürfe nur berechtigten Nutzern zugänglich macht, erhält **nur dieser manuelle Import-Job auf main** ein kurzlebiges contents:write-Token. Die geprüfte Import-Logik benutzt ausschließlich GET-Aufrufe und führt das Paket nicht aus; der Job hat keinen Zugriff auf das Signierungs-Environment. Das Token wird nicht an lokale Build-Skripte oder andere Jobs weitergegeben. Der Import erstellt ein einzelnes unveränderliches Actions-Artefakt mit Paket und Receipt (sieben Tage Aufbewahrung). Alle eigentlichen Builds und Verify-Jobs behalten Leserechte. Die lokale Übergabedatei handoff.txt enthält die Import-Run-ID und beide SHA-256-Werte. Bei einem fehlgeschlagenen Import nur den dritten Befehl erneut ausführen, sofern draft-handoff.txt bereits vorhanden ist.

```bash
REPO=MTSmash-TMP-Networks/Privacy-Browser
LOCAL=$(cat "$OUT/handoff.txt")
gh workflow run check.yml --repo "$REPO" --ref main -f local_arm64="$LOCAL"
```

Den neu erstellten Browser-Check vollständig abwarten. Der lokale ARM64-Slot importiert die beiden fixierten Dateien auf einem normalen Ubuntu-Runner. Alle sonstigen Browser-Tests bleiben aktiv. Automatische Push- und PR-Prüfungen laufen separat als Quick syntax checks und starten keine native Installer-Matrix. Der obige manuelle Browser-Check ist vor der Release-Freigabe erforderlich. Die Vorprüfung verlangt den neuesten erfolgreichen vollständigen Check desselben Commits. Bereits gestartete ältere Läufe werden durch die Workflow-Umstellung nicht automatisch abgebrochen.

```bash
gh workflow run publish-stable.yml --repo "$REPO" --ref main \
  -f version=0.6.25 -f mode=publish -f local_arm64="$LOCAL"
```

Der Release baut die drei anderen Plattformen wie bisher. Der ARM64-Slot lädt den lokalen Installer aus dem fixierten erfolgreichen Import-Run, prüft Archivherkunft, SHA-256, Größe, Format, Version, Commit, Runtime und Receipt. Nur das Paket wird als release-darwin-arm64 im aktuellen Run hochgeladen. Die reguläre Vier-Artefakt-Prüfung prüft zusätzlich den lokalen Installer-Hash vor und nach manueller Freigabe. Die Verify-Zusammenfassung nennt die Herkunft und beide Hashes. Erst nach eigener Prüfung des lokalen Logs und der Summary production-release freigeben. Die Signierungsphase führt keinen lokalen Installer aus und verwendet ausschließlich den bestehenden Update-Schlüssel.

Vertrauensgrenze: Die Prüfresultate werden vom Betreiber bestätigt, nicht von GitHub unabhängig attestiert. Ein kompromittierter lokaler Mac oder ein absichtlich verfälschter Receipt ist nicht durch einen Hash allein erkennbar. Deshalb nur auf dem eigenen vertrauenswürdigen Mac bauen, Source und Log prüfen und niemals fremde lokale Pakete übernehmen. Der einmalige Draft-Import hat für den Entwurfszugriff technisch Contents-Schreibberechtigung. Der eingecheckte Import-Code verwendet nur GET-Aufrufe und besitzt keinen Signierungsschlüssel. Normale Builds bleiben read-only. Der normale gehostete Modus bleibt unverändert verfügbar (local_arm64 weglassen). Nach erfolgreichem stabilen Release kann der separate lokale Draft manuell gelöscht werden; niemals den stabilen Release löschen.

Bei einem neuen Commit müssen Paket und Receipt neu gebaut werden. Bei einem fehlgeschlagenen Publish-Run einen neuen Workflow mit derselben gepinnten Übergabe starten, niemals einen genehmigten Lauf erneut ausführen. Nach Ablauf des Import-Artefakts einen neuen Import starten. Die Version in publish-stable muss der jeweiligen Quellversion entsprechen.
