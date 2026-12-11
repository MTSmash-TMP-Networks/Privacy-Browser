# Privacy Browser

![Privacy Browser Logo](docs/privacy-browser-logo.jpg)

**Ein Desktop-Browser für mehr Kontrolle über die eigene Privatsphäre.**

Privacy Browser ist ein eigenständiges, quelloffenes Browserprojekt der **TMP-SYSTEM-SERVICE GmbH**. Entwickelt wird die Anwendung von Marek Templin. Unser Ziel ist ein alltagstauglicher Browser, der moderne Webtechnologien mit transparenten Datenschutzfunktionen und nützlichen lokalen Werkzeugen verbindet.

Wir stellen den Browser auch externen Anwenderinnen und Anwendern zur Verfügung. Das Projekt wird laufend weiterentwickelt. Wer den Browser ausprobiert, im Alltag nutzt oder Verbesserungsvorschläge hat, ist herzlich eingeladen, uns Rückmeldung zu geben.

[**Aktuelle Version herunterladen**](https://github.com/MTSmash-TMP-Networks/Privacy-Browser/releases/latest) · [**Fehler melden und Funktionen vorschlagen**](https://github.com/MTSmash-TMP-Networks/Privacy-Browser/issues) · [Versionshistorie](docs/Versionshistorie.md)

## Was bietet Privacy Browser?

| Bereich | Funktionen |
| --- | --- |
| Datenschutz | Flüchtige Browsersitzungen, lokale Tracking-Regeln, Einschränkung von Drittanbieter-Cookies, konfigurierbare Schutzstufen und Identitätswechsel. |
| Alltag | Tabs und separate Fenster, Lesezeichen, Chronik, Adressvervollständigung, PDF-Anzeige, Seitensuche, Downloads und Druck. |
| Persönliches Profil | Verschlüsselter Passworttresor, Passwortimport aus Firefox und Chrome, Autofill und optionales Behalten geeigneter Website-Cookies. |
| Webseitenarchiv | Visuelle Offline-Kopien mit gespeicherten Bildern, Layout und CSS, lokale Volltextsuche sowie Bild-, Video- und Linkindex. |
| Eigene Suchmaschine | Lokaler SQLite-/FTS5-Index, komprimierte HTML-Archive und optional freigegebene Suchergebnisse und Offline-Webseiten für andere Browser. |
| Medien | Download unterstützter Videos und Reels, unter anderem von Instagram und Facebook, soweit die Quelle technisch zugänglich ist und die Nutzung erlaubt ist. |
| Werkzeuge | HTML-Analyse, Quelltext, WHOIS/IP-Informationen und native Chromium-Entwicklerwerkzeuge. |
| Netzwerk | Systemverbindung einschließlich VPN oder selbst konfigurierte SOCKS5-Ausgänge. |

## Download und Installation

Die reguläre Desktop-Ausgabe basiert auf Chromium und Electron. Die passenden Installationspakete stehen bei den [GitHub Releases](https://github.com/MTSmash-TMP-Networks/Privacy-Browser/releases) zur Verfügung. Bitte die neueste tatsächlich veröffentlichte Version verwenden.

| Betriebssystem | Paket |
| --- | --- |
| Windows x64 | `Privacy-Browser-*-Windows-x64-Setup.exe` |
| macOS ab 13, Apple Silicon (M-Serie) | `Privacy-Browser-*-macOS-Apple-Silicon.pkg` |
| macOS ab 13, Intel | `Privacy-Browser-*-macOS-Intel.pkg` |
| Debian, Ubuntu und Linux Mint (amd64) | `Privacy-Browser-*-Linux-amd64.deb` |

Unter Windows oder macOS das passende Installationspaket öffnen und die Anwendung anschließend über das Startmenü bzw. Programme starten. Unter Debian-basierten Linux-Systemen kann die heruntergeladene DEB-Datei mit der Paketverwaltung oder beispielsweise im Downloadordner per Terminal installiert werden:

```sh
sudo apt install ./Privacy-Browser-*-Linux-amd64.deb
privacy-browser
```

Der Platzhalter setzt voraus, dass sich genau ein passendes Paket im aktuellen Verzeichnis befindet. Die Veröffentlichungen enthalten geprüfte Paketprüfsummen und einen signierten Update-Manifest-Kanal. Die Betriebssystem-Vertrauensprüfung (z. B. Gatekeeper und SmartScreen) ist davon unabhängig; eine notarielle oder kommerzielle Herstellersignatur ist nicht für jedes Paket vorausgesetzt. Sicherheitswarnungen sollten nicht ungeprüft umgangen werden.

## Datenschutz und eigene Daten

Beim normalen Surfen verwendet Privacy Browser eine getrennte, flüchtige Sitzung. Mit einem freiwillig angelegten persönlichen Profil lassen sich Lesezeichen, Passwörter und geeignete Website-Anmeldungen verschlüsselt behalten. Nach einem Neustart muss das Profil mit dem Masterpasswort entsperrt werden. Bereits geöffnete Webseiten gegebenenfalls neu laden.

Die lokale Suchmaschine und das Webseitenarchiv sind unabhängig vom Passworttresor. Nur ausdrücklich erfasste Inhalte werden dauerhaft gespeichert. Die Archivdatenbank ist derzeit nicht verschlüsselt. Eine Veröffentlichung von Suchtreffern und vollständigen Offline-Webseiten erfordert jeweils eine ausdrückliche Freigabe. Bereits heruntergeladene Kopien können nach einem Widerruf nicht zurückgerufen werden.

Die öffentliche Nutzung setzt keinen eigenen Server voraus. Lokale Erfassung, Archiv und Suche funktionieren unabhängig von einer optionalen internen Indexer-Anbindung. Beim Öffnen des Archivmenüs wird deren Verfügbarkeit über die lokale Namensauflösung des Betriebssystems und eine direkte Verbindung mit einer kurzen Anfrage ohne Seiteninhalte und Cookies geprüft; nur bei erfolgreicher Prüfung werden interne Übertragungsfunktionen angezeigt. Keine automatische Übertragung ohne entsprechende Nutzerfreigabe. Interne Dienste sind nicht Bestandteil des öffentlichen Angebots.

Der Browser ist kein Anonymitätsdienst und ersetzt kein VPN, keinen gepflegten Betriebssystem-Sicherheitsstand oder eine sorgfältige Prüfung sensibler Vorgänge. Ein Website-Login bleibt für den jeweiligen Dienst erkennbar. Kamera, Mikrofon und Desktopaufnahme sind bewusst eingeschränkt. Einzelne Login-Verfahren, DRM-Medien oder Webseiten können aufgrund der Schutzfunktionen nicht vollständig funktionieren. Ein unabhängiger Sicherheitsaudit des Gesamtprodukts ist nicht als abgeschlossen ausgewiesen.

[Datenschutz, Bedrohungsmodell und Betriebsgrenzen](docs/Datenschutz.md)

## Webseiten lokal archivieren und durchsuchen

Über das Archivsymbol in der Symbolleiste lässt sich eine geeignete Webseite visuell lokal indexieren. Unter Werkzeuge → Eigene Suchmaschine können gespeicherte Seiten durchsucht und direkt offline geöffnet werden. Visuelle Kopien zeigen die tatsächlich gespeicherten Bilder und Layoutinformationen; ältere kompakte Kopien enthalten möglicherweise weniger Daten.

Wer ausgewählte Inhalte über einen anderen Browser bereitstellen möchte, kann den optionalen Freigabedienst ausdrücklich starten und einzelne Suchtreffer bzw. Offline-Seiten freigeben. Für Zugriffe über das Internet ist ein selbst verwalteter HTTPS-Reverse-Proxy erforderlich. Den geheimen Freigabelink nur berechtigten Personen geben. Bitte nur Inhalte archivieren, herunterladen und veröffentlichen, für die die nötigen Rechte vorliegen.

## Hilf uns, Privacy Browser zu verbessern

Wir freuen uns ausdrücklich über Störungsmeldungen, Hinweise auf inkompatible Webseiten und Vorschläge für neue Funktionen. Rückmeldungen aus der praktischen Nutzung helfen uns, Fehler zu reproduzieren und den Browser zuverlässiger zu machen.

**[Störung melden](https://github.com/MTSmash-TMP-Networks/Privacy-Browser/issues/new/choose)**

Für eine hilfreiche Meldung bitte möglichst angeben:

- Browser-Version, Betriebssystem und Architektur (z. B. macOS Apple Silicon).
- Betroffene Funktion bzw. Website, soweit sie öffentlich genannt werden darf.
- Schritte, mit denen sich der Fehler reproduzieren lässt.
- Erwartetes Verhalten und tatsächliches Ergebnis.
- Optional einen bereinigten Screenshot oder eine relevante Fehlermeldung.

Bitte keine Passwörter, Cookies, Sitzungstoken, privaten URL-Parameter, Kundendaten oder vollständigen persönlichen Profile in öffentlichen Issues veröffentlichen. Sicherheitslücken bitte vertraulich nach den Hinweisen in [SECURITY.md](SECURITY.md) melden.

## Quellcode, Entwicklung und technische Dokumentation

Der eigene Quellcode steht unter der MIT-Lizenz. Die mitgelieferten Komponenten behalten ihre jeweiligen Lizenzen. Die Hauptausgabe verwendet Electron 45.5.0 und Chromium 156.0.8078.109; der optionale Gecko-Adapter ist eine separate Linux-Vorschau. Die Engine und lokalen Filter werden mit dem Build bereitgestellt.

- [Versionshistorie](docs/Versionshistorie.md)
- [Architektur und Projektstruktur](docs/Architektur.md)
- [Schnittstellen und Regelsyntax](docs/API.md)
- [Build und Verifikation](docs/Build.md)
- [GitHub-Release-Ablauf](docs/GitHub-Release.md)
- [Prüfergebnisse und Betriebsgrenzen](docs/Pruefung.md)
- [Komponenten und Lizenzen](docs/Komponenten.md)
- [MIT-Lizenz](LICENSE)

Mit Python 3.12, einem C++17-Compiler und Node.js 24.22.3 lassen sich die Kern- und Adaptertests ausführen. Weitere Informationen zum Nachbau stehen in der Build-Dokumentation.

```sh
python3 tools/build.py --engine gecko --test
python3 tools/build.py --engine chromium --out out-chromium
```

**TMP-SYSTEM-SERVICE GmbH · Privacy Browser**

Vielen Dank an alle, die das Projekt ausprobieren, Fehler melden und zu seiner Weiterentwicklung beitragen.
