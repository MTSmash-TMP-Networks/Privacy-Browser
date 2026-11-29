# Komponenten, Herkunft und Lizenzen

| Komponente | Aufgabe | Herkunft |
| --- | --- | --- |
| Privacy Browser 0.5.1 | Regelkern, Adapter, Oberfläche, Starter und Paketbau | Eigener MIT-Lizenztext im Projektstamm |
| TMP Scraper Sender 1.0 | Mitgelieferte Integration für die Indexierung der aktiven Seite | Nach dem Datenvertrag der vom Auftraggeber bereitgestellten Erweiterung neu implementiert. Das mitgelieferte Spinnensymbol ist enthalten. |
| Electron 45.5.0 | Chromium-Laufzeit der vier eigenständigen Installer | [Electron-Release](https://github.com/electron/electron/releases/tag/v45.5.0) und [Quellstand](https://github.com/electron/electron/tree/v45.5.0) |
| Chromium 156.0.8078.109 und Node.js 24.22.3 | Bestandteile dieser Electron-Laufzeit | [Versionszuordnung und Upstream-Verweise](https://releases.electronjs.org/release/v45.5.0) |
| Firefox Desktop 160.0.1 | Lokal geprüfte alternative Gecko-Engine | [Mozilla-Release](https://archive.mozilla.org/pub/firefox/releases/160.0.1/) und [Source-Archiv](https://archive.mozilla.org/pub/firefox/releases/160.0.1/source/) |
| @electron/asar, @electron/fuses, resedit | Nur Build, mit transitiven Versionen und Integritätswerten | packaging/package-lock.json und die zugehörigen npm-Paketlizenzen |
| Mediabunny 1.66.4 | Lokale Containerverarbeitung und Zusammenführen von Ton und Bild | MPL-2.0, vollständiges npm-Quellarchiv in packaging/media/sources/ |
| m3u8-parser 7.2.1, mpd-parser 1.4.1 | Lesen der HLS- und DASH-Wiedergabelisten | Apache-2.0, genaue Abhängigkeiten unter packaging/media/package-lock.json, Lizenzsammlung im ASAR unter vendor/LICENSES.txt |
| NSIS, dpkg, xar, cpio, bomutils, Zig | Werkzeuge für native Pakete und Cross-Builds | Versionen, Referenz und Verwendung in Build.md |

Die maschinenlesbare Übersicht liegt in SBOM.cdx.json. Sie führt direkte Laufzeiten und die npm-Buildabhängigkeiten auf. Chromium enthält weitere Drittbibliotheken. Die genaue Upstream-Lizenzsammlung wird mit der jeweiligen Runtime ausgeliefert. Die Übersicht ersetzt kein vollständiges transitive-CVE-Audit des gesamten Chromium- oder Gecko-Quellbaums. Das zusätzliche Gecko-DEB verteilt eigenen Code und verwendet lokal vorhandene Mozilla-Programmdateien. Produktkennzeichen und Drittsoftware unterliegen ihren jeweiligen Rechten.
