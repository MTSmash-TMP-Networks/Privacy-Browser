# Build, Prüfung und Veröffentlichung

## Eingaben

Der eigene C++17-Kern benötigt eine Standardbibliothek. Die Laufzeitdateien und Prüfsummen für Electron liegen in packaging/electron-lock.json. Bei der Herstellung wurden die SHA-256-Werte des npm-Pakets mit den unabhängigen Release-Metadaten der GitHub-Assets abgeglichen. Der Gecko-Test verwendete den Mozilla-Tarball 160.0.1, dessen SHA-512 gegen die signierte SHA512SUMS geprüft wurde. Der Mozilla-Hauptschlüssel hatte den Fingerabdruck 14F26682D0916CDD81E37B6D61B7B526D98F0353. [Electron 45.5.0](https://releases.electronjs.org/release/v45.5.0) · [Mozilla-Schlüsselwechsel](https://blog.mozilla.org/security/2026/08/10/updated-gpg-key-for-signing-firefox-and-thunderbird-releases/)

## Gemeinsame Schritte

Am besten einen neuen, leeren Arbeitsbaum mit Python 3.12 und Node.js 24.22.3 verwenden. Für MSVC die Developer Command Prompt öffnen und beim Kern-Build optional --cxx cl angeben. Alle heruntergeladenen Werkzeuge sind Build-Abhängigkeiten. Nach dem Bezug der gepinnten Archive kann der Paketbau offline erfolgen.

```sh
python3 tools/build.py --engine chromium --test --out out-chromium
python3 tools/build.py --engine gecko --test --out out-gecko
npm ci --prefix packaging --ignore-scripts
npm audit --prefix packaging
python3 tools/ci_runtime.py linux-x64 electron-linux.zip
python3 packaging/release.py linux-x64 electron-linux.zip --output dist
python3 packaging/gecko_deb.py --output dist
```

| Ziel | Befehl nach npm ci | Zusätzliche Werkzeuge |
| --- | --- | --- |
| Windows x64 | python packaging/release.py win32-x64 electron-win.zip --output dist | NSIS 3.11, optional MAKENSIS als absoluter Pfad |
| macOS Apple Silicon | python3 packaging/release.py darwin-arm64 electron-arm.zip --output dist | Apple Command Line Tools mit clang++ und pkgbuild |
| macOS Intel | python3 packaging/release.py darwin-x64 electron-intel.zip --output dist | Apple Command Line Tools |
| Linux amd64 | python3 packaging/release.py linux-x64 electron-linux.zip --output dist | dpkg-deb, xz |
| macOS-Paket auf Linux | Gleiches Ziel und zusätzlich --zig /pfad/zu/zig | Zig 0.15.2, cpio 2.15, xar 1.8, mkbom aus bomutils c247002e2f49878bab32dd0fcf805810ae0992cb |

Der zum jeweiligen Ziel passende Aufruf lautet beispielsweise `python3 tools/ci_runtime.py win32-x64 electron-win.zip`. Die Paketnamen sind frei wählbar; maßgeblich ist die geprüfte Prüfsumme. Die eigene App ist als ASAR eingebettet. Windows prüft den ASAR-Header gegen eine PE-Ressource. Linux installiert unter /opt mit Paketmanagerrechten. Der native macOS-Starter prüft SHA-256 vor dem Start des unveränderten inneren Electron-Bundles. Für Windows und Linux schließt der Build RunAsNode, Node-Optionen und Node-CLI-Inspektionsargumente per Fuse.

## Reproduzierbarkeit

SOURCE_DATE_EPOCH ist standardmäßig 1767225600. inputs, Compiler und Paketwerkzeuge müssen übereinstimmen. Das Quellarchiv enthält stabile Reihenfolge und Zeitstempel. Signiert und notarisiert wird erst nach dem Vergleich der unsignierten Artefakte. Ein plattformübergreifender, unabhängiger Nachbauer ist für die Freigabe vorgesehen. Das historische Prüfprotokoll zu 0.5.1 steht in Pruefung.md. Den Prüfstand für 0.5.5 beschreibt Version-0.5.5.md. Die separate SHA256-Datei deckt die vier eigenständigen Chromium-Installer, das Quellarchiv und das Handbuch ab.

## Release-Schlüssel und Signierung

Die vier Chromium-Pakete dieses Kandidaten sind nicht vom Herausgeber signiert. SHA-256-Vergleiche setzen eine vertrauenswürdige Referenz voraus.

- **Windows.** Auf dem nativen Signing-Runner PB_WINDOWS_CERT_SHA1 für das Zertifikat im lokalen Zertifikatsspeicher, PB_SIGNTOOL optional als Pfad und PB_TIMESTAMP_URL für den autorisierten HTTPS-Zeitstempeldienst setzen. Der Build signiert die modifizierte Browser-EXE und die Setup-EXE mit SHA-256 und prüft anschließend beide mit signtool verify.
- **macOS.** Auf dem Mac PB_MAC_APP_IDENTITY und PB_MAC_INSTALLER_IDENTITY für die beiden verifizierten Developer-ID-Identitäten setzen. PB_NOTARY_PROFILE benennt das vorhandene Keychain-Profil für die Notarisierung. Der Build prüft die Signatur, wartet auf das Notarisierungsergebnis und prüft das angeheftete Ticket. Für eine Produktionsfreigabe müssen alle Schritte erfolgreich sein.
- **Linux und Manifest.** Ein benannter Release-Verantwortlicher signiert das verifizierte SHA256-Manifest mit dem organisatorischen Release-Schlüssel. Bei einem Debian-Repository zusätzlich Release/InRelease signieren. Beispiel unten. Den Fingerabdruck über einen zweiten Kanal veröffentlichen.
- **Betrieb.** Signing-Zugänge ausschließlich in einer geschützten Release-Umgebung mit minimalen Berechtigungen verwenden. HSM oder verwalteten Schlüsselspeicher, Vier-Augen-Freigabe, getrennte Build- und Signing-Rollen, Rotation, Widerruf und Wiederherstellung dokumentieren. Die CI für Pull Requests erhält keine Signing-Secrets.

```sh
gpg --local-user "$RELEASE_FINGERPRINT" --armor --detach-sign Privacy-Browser-0.5.5-SHA256.txt
gpg --verify Privacy-Browser-0.5.5-SHA256.txt.asc Privacy-Browser-0.5.5-SHA256.txt
sha256sum --check Privacy-Browser-0.5.5-SHA256.txt
```

## Upstream-Patches

Den Verantwortlichen für Engine-Updates festlegen. Release-Advisories kontrollieren, neue Version und unabhängige Hashes prüfen, den Lock sowie Versionsprüfungen aktualisieren und den gesamten Prüfpfad erneut ausführen. Für ein dringendes Update die Zeit vom Upstream-Fix bis zum auslieferbaren Build messen. Jeder neue Stand braucht den Kontrolltest für aktive Seiten, externe Anfragen und Mikrofon. Die Anwendung prüft beim Start nicht selbst auf neue Releases. [Electron Releases](https://releases.electronjs.org/) · [Mozilla Security Advisories](https://www.mozilla.org/security/known-vulnerabilities/firefox/)


## Medienkomponenten erneut bauen

Im eingecheckten Zustand liegen die fertigen Module unter engines/chromium/vendor/. Die unmodifizierten Quellarchive der Medienabhängigkeiten sind im Quellpaket unter packaging/media/sources/ enthalten. packaging/media/package-lock.json legt Versionen und SHA-512-Integritätswerte fest. Der folgende Neubau verwendet das gepinnte esbuild und übernimmt die Node-Ausgabe von Mediabunny samt Lizenzhinweisen.

~~~sh
npm ci --prefix packaging/media --ignore-scripts
node packaging/media/build.cjs
npm audit --prefix packaging/media
~~~

Für den Linux-Funktionstest sind FFmpeg/ffprobe, OpenSSL und NSS certutil erforderlich. Endnutzer benötigen diese Testwerkzeuge für die Videofunktionen des Browsers nicht.

~~~sh
python3 tools/test_browser_tools.py /pfad/zu/electron
python3 tools/test_browser_tools.py /pfad/zu/electron --asar /opt/privacy-browser/resources/app.asar
python3 tools/test_meta_videos.py /pfad/zu/electron --asar /opt/privacy-browser/resources/app.asar
~~~


Mit der Option `--instagram-url` am Werkzeug `test_meta_videos.py` lässt sich die angegebene Reel-Adresse im lokalen HTTPS-Test verwenden. Die Videodateien für diesen Test erzeugt FFmpeg.

## Historischer Nachbau der ausgelieferten 0.5.1-Pakete

**Nur mit dem unveränderten Quellbaum von 0.5.1 verwenden.** Für 0.5.5 den oben dokumentierten normalen Paketbau mit `packaging/release.py` verwenden. `docs/rebuild-sha256.txt` enthält ausschließlich die früheren 0.5.1-Paketprüfsummen.

Die ausgelieferte Version verwendet die mit SHA-256 festgelegten Runtime-Pakete aus 0.5.0. Ihre Namen und erwarteten Hashes stehen in `packaging/refresh.py`. In einem eigenen Eingabeordner werden die vier unveränderten Installer benötigt. Der folgende Weg läuft unter Linux mit Python ab 3.11, POSIX cksum und dpkg-deb. Im Referenzbau war SOURCE_DATE_EPOCH auf 1767225600 gesetzt.

```sh
python3 packaging/refresh.py ./pakete-0.5.0 ./dist --jobs 2
python3 tools/verify_refresh.py ./pakete-0.5.0 ./dist
python3 tools/pack_source.py ./dist/Privacy-Browser-0.5.1-Quellcode.zip
```

Das Werkzeug erstellt das ASAR aus dem aktuellen Baum, aktualisiert die Integritätsreferenz in der Windows-Anwendung und im äußeren macOS-Starter und erzeugt die Plattformmetadaten neu. Der unabhängige Vergleich liest die vier veröffentlichten Nutzlasten, prüft alle Projektdateien gegen den Quellbaum und vergleicht die unveränderten Laufzeitdateien mit dem geprüften Vorgänger. Für einen frisch bezogenen Upstream oder eine signierte Veröffentlichung dient weiterhin `packaging/release.py`. Nach einem Engine-Wechsel sind neue Referenzwerte und Tests fällig.

Die einseitige Kurzanleitung lässt sich mit ReportLab 4.4.9, Pillow und den Open-Sans-Schriften nachbauen. Die Ausgabe verwendet reproduzierbare PDF-Metadaten.

```sh
python3 tools/make_guide.py ./dist/Privacy-Browser-0.5.5-Kurzanleitung.pdf
```
