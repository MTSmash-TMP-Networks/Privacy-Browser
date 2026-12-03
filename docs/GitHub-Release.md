# GitHub-Release ohne lokalen Mac

Der Workflow **Publish stable release** ist ausschließlich manuell auslösbar. Er benutzt dieselbe Vier-Plattform-Installer-Pipeline wie das bisherige lokale Skript. Kein Versionswechsel und keine Browseränderung allein durch die Einrichtung dieses Workflows.

## Einmalige Einrichtung (Repository-Administrator)

1. Den aktuell laufenden lokalen Release vollständig abschließen. Keine parallelen lokalen und CI-Veröffentlichungen derselben Version.
2. Repository → Settings → Environments → New environment: `production-release`.
3. Required reviewers: vertrauenswürdigen Betreiber bzw. Release-Verantwortliche auswählen. Möglichst Prevent self-review aktivieren und eine zweite berechtigte Person für die Freigabe einsetzen. Falls nur ein Betreiber vorhanden ist, Prevent self-review deaktiviert lassen, damit die manuelle Freigabe durch denselben Betreiber möglich bleibt. Administrativen Bypass deaktivieren.
4. Deployment branches and tags → Selected branches and tags → ausschließlich **Branch** `main`, keine Tag-Regeln oder Wildcards.
5. Den Zugriff auf das Repository und auf Änderungen an `main`, den Workflows und Signierungsskripten beschränken. Branch-/Ruleset-Schutz mit Review für Workflow-Änderungen wird empfohlen. Die Environment-Freigabe allein schützt nicht vor manipulierten Workflows, die ein Betreiber versehentlich genehmigt.
6. Den bisherigen öffentlichen Schlüssel lokal prüfen (DER-SHA-256 muss `426f247d43ca806a949ec34b4e398e80a91160e692a7534964bae1d68e6dc507` sein). Dann **nur** in dieser Umgebung das Secret `PB_PUBLISHER_PRIVATE_KEY` mit dem vorhandenen privaten Schlüssel anlegen. Niemals als Repository-Secret, Datei im Repository, Workflow-Input oder Chat-Nachricht. Der Mac bzw. ein verschlüsseltes Offline-Backup bleibt als Wiederherstellungsmöglichkeit erhalten.

Einmalig auf dem bisherigen Mac, nachdem die Freigaberegeln eingerichtet wurden:

```sh
openssl pkey -pubin -in "$HOME/.privacy-browser-release-keys/publisher-public.pem" -outform DER | openssl dgst -sha256
```

Nur bei passendem Fingerabdruck und vorhandenen Schutzregeln:

```sh
key="$HOME/.privacy-browser-release-keys/publisher-private.pem"
if [ -f "$key" ] && [ "$(openssl pkey -in "$key" -pubout -outform DER | openssl dgst -sha256 | awk '{print $NF}')" = "426f247d43ca806a949ec34b4e398e80a91160e692a7534964bae1d68e6dc507" ]; then
  gh secret set PB_PUBLISHER_PRIVATE_KEY --env production-release --repo MTSmash-TMP-Networks/Privacy-Browser < "$key"
else
  echo "Abbruch: Originaler Signaturschluessel fehlt oder stimmt nicht."
fi
```

Der Befehl liest die Datei direkt; der Schlüssel erscheint nicht in der Kommandozeile oder Terminalausgabe. GitHub verwahrt ihn als verschlüsseltes Environment Secret. Das ist eine ausdrückliche Änderung des bisherigen lokalen Vertrauensmodells: GitHub, berechtigte Repository-Administratoren und genehmigte Workflow-Ausführung werden Teil der Signierungs-Vertrauenskette. Kein Ersatz für HSM oder separaten Signierungsserver.

## Routineprüfungen und Release

Bei Push auf main und Pull Requests läuft nur **Quick syntax checks** (JavaScript, Python und JSON, ohne Installer, Browser-Runtimes oder Abhängigkeitsinstallation). Die Prüfung belegt keine funktionale Korrektheit. C++-Build, Sicherheits-, Integrations- und Installer-Tests bleiben in der vollständigen Release-Prüfung. Bei Änderungen an Branch-Protection oder Rulesets muss der Betreiber den neuen Quick-Syntax-Job gegebenenfalls als erforderlichen PR-Check auswählen; die Produktionsfreigabe bleibt unverändert.

Vor einem stabilen Release den vollständigen **Browser checks**-Workflow für den exakten main-Commit manuell starten. Für den lokalen Apple-Silicon-Build die Übergabe aus handoff.txt verwenden (siehe unten). Der Release-Preflight verlangt weiterhin einen erfolgreichen vollständigen Browser-Check für exakt diesen Commit; ein grüner Syntax-Check reicht nicht.

## Zukünftige Nutzung

1. Nach einer neuen Version und erfolgreichen manuellen Browser checks: Actions → Publish stable release → Run workflow → Branch main → exakte Versionsnummer ohne v.
2. `verify-only` (Vorgabe) baut und überprüft alle vier Installer ohne Schlüssel oder Veröffentlichungsrechte. Damit kann auch die aktuelle bereits veröffentlichte Version zum Test verwendet werden.
3. `publish` nur für eine neue, noch nicht veröffentlichte Version. Nach erfolgreichen Builds und Archiv-/Installer-Prüfungen wartet der Job in production-release auf Review deployments → Approve and deploy. Prüfe die exakte Commit-ID und die Workflow-Änderungen vor Freigabe.
4. Der Workflow prüft das tatsächliche Review über die GitHub-API, erneut die Herkunft und SHA-256 aller vier Artefakte, die exakte Versionsnummer und den ursprünglichen öffentlichen Schlüssel. Er signiert das Manifest, löscht die temporäre Schlüsseldatei und lädt einen Entwurf hoch. Erst nach Größen-, Hash-, Commit-, Versions- und Entwurfsprüfungen wird der stabile Release freigegeben. Der /latest-Endpunkt wird anschließend geprüft.
5. Bei Fehlern: keine automatische Löschung oder Überschreibung eines Entwurfs. Fehlgeschlagene Signierungs-/Publish-Jobs nicht erneut ausführen; neuen Workflow starten, nachdem vorhandene Entwürfe kontrolliert wurden. Das lokale Skript bleibt als Rückfalloption.

Das Environment-Secret darf ausschließlich in der genehmigten Signierungsphase verfügbar sein. Die Build- und Verify-Jobs besitzen keine Schreibrechte am Repository und erhalten keinen privaten Schlüssel. Der Signierungsjob führt keine heruntergeladenen Installer aus. Normale Pushes und Pull Requests veröffentlichen nichts. Die Signatur schützt das Update-Manifest und die Installer-Hashes; sie ersetzt keine Betriebssystemsignatur/Notarisierung.

## Alternative bei blockiertem Apple-Silicon-Runner

Siehe [lokaler ARM64-Build](Lokaler-ARM64-Build.md). Die vier Artefakte des aktuellen Release-Runs, die Versionsprüfung, die manuelle Produktionsfreigabe und der ursprüngliche Manifest-Schlüssel bleiben verpflichtend. Der lokale Betreiber-Build ersetzt ausschließlich die native ARM64-Jobausführung; er ist kein unabhängiger GitHub-Build-Nachweis.
