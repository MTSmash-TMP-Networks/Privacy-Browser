# Privacy Browser 0.6.33 (Entwicklung)

## macOS: vollständige App-Signatur

Die bisherige lokale ARM64-Paketierung enthielt ohne Developer-ID lediglich die vom Linker erzeugte Mach-O-Signatur. Eine installierte App meldete `Info.plist=not bound`, `Sealed Resources=none` und scheiterte bei `codesign --verify --deep --strict`. Der native Build signiert jetzt das fertige äußere App-Bundle mit `org.privacybrowser.desktop`: lokal per Ad-hoc-Signatur, bei vorhandener explizit konfigurierter Developer-ID wie bisher mit Hardened Runtime und Zeitstempel. Die unveränderte eingebettete Electron.app wird vorab geprüft und nicht neu signiert. Die ASAR-Integritätsprüfung und TLS-Regeln bleiben unverändert.

Die native Paketprüfung expandiert nun den vollständigen PKG-Payload und prüft erneut die App-Signatur einschließlich gebundener Info.plist, Ressourcen und Bundle-ID. Ein fehlerhaftes Bundle lässt die native Prüfung scheitern. Die lokale Build-Übergabe verwendet weiterhin keine privaten Signaturschlüssel. Die Ad-hoc-Signatur ist keine Developer-ID und keine Notarisierung. Apple empfiehlt für zuverlässige lokale Netzwerkberechtigungen über Updates hinweg eine Apple-ausgestellte Identität (TN3179).

Native Signierungs- und LAN-Tests stehen noch aus. Nach Installation die App über Finder starten, gegebenenfalls den Eintrag unter Datenschutz & Sicherheit > Lokales Netzwerk entfernen und erneut bestätigen. HTTP und HTTPS zur LAN-IP testen. Nicht allein aus einem erfolgreichen Terminalstart auf korrekte App-Berechtigungen schließen. Die beobachtete fehlerhafte Signatur ist bestätigt; der kausale Zusammenhang mit dem EVA-Verbindungsproblem muss praktisch geprüft werden.

https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy
