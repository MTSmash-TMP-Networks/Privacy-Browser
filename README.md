# Privacy Browser
TMP-Networks – offizieller Quellcode- und GitHub-Release-Kanal.

## Status

Der [vierplattformige Build-Workflow](.github/workflows/build-release.yml) ist eingerichtet. Der vollständige Quellcode der Version 0.6.2 und das signierte Live-Release sind noch nicht veröffentlicht. Der Workflow darf erst nach dem vollständigen Quellcode-Upload ausgelöst werden.

## Veröffentlichung

Das Quellcodepaket 0.6.2 enthält `tools/github_release.py`. Dieses Skript läuft auf dem Rechner des Herausgebers mit authentifiziertem GitHub CLI: Es veröffentlicht den vollständigen Quellcode, startet den Build, wartet auf erfolgreiche Plattformtests, lädt die vier Installer herunter und signiert das Manifest lokal. Erst nach Uploadprüfung und Bestätigung wird das Release veröffentlicht. Der private RSA-Schlüssel bleibt lokal und wird nie ins Repository oder in GitHub Actions kopiert.

Der Browser unterstützt ab 0.6.1 signierte Update-Manifeste. Unter Hilfe > Update-Schlüssel einrichten muss einmalig der unabhängig verifizierte öffentliche Schlüssel importiert werden. Danach können passende Releases über Hilfe > Nach Updates suchen installiert werden.

[GitHub Actions](https://github.com/MTSmash-TMP-Networks/Privacy-Browser/actions) · [Releases](https://github.com/MTSmash-TMP-Networks/Privacy-Browser/releases)

Keine Testdateien werden als produktive Installer veröffentlicht. Manifest-Signierung ist von Apple Developer ID / Windows Authenticode zu unterscheiden.
