# Privacy Browser 0.6.33

## macOS: vollständige App-Signaturen

Die Diagnose auf dem Mac zeigt: Das SHA-256-geprüfte Electron-Originalarchiv enthält bereits keine `_CodeSignature/CodeResources`-Dateien. Auch die separat entpackte Electron.app besteht die strikte Signaturprüfung nicht. Es handelt sich nicht um nachgewiesenen Ressourcenverlust bei der PKG-Erstellung. Die äußere Privacy Browser.app war ebenfalls nur linker-signiert.

Der native Paketbau signiert die aus dem unveränderten, gepinnten Originalarchiv extrahierten Mach-O-Dateien, Framework-Versionen, eingebetteten Apps und zuletzt das äußere Bundle in dieser Reihenfolge. Symlinks werden nicht verfolgt, Frameworks erhalten keine App-Entitlements. Lokal wird eine Ad-hoc-Signatur eingesetzt; die bestehende optionale Developer-ID-Konfiguration signiert mit Hardened Runtime und Zeitstempel. Vorhandene App-Entitlements werden berücksichtigt; für hardened Electron-App-Code wird die JIT-Berechtigung gesetzt. Es werden keine TLS-, Sandbox- oder Library-Validation-Schutzmechanismen abgeschaltet. Die Quellarchiv-Prüfsumme und der ASAR-Integritätspin bleiben unverändert; die gepackten Mach-O-Dateien ändern sich durch die Signierung erwartungsgemäß.

Die Signaturprüfung kontrolliert die eingebettete Electron.app, die äußere Bundle-ID, gebundene Info.plist und Ressourcen sowie das vollständig expandierte native PKG. Ein Fehler stoppt den Build. Ad-hoc-Signierung ist keine Apple Developer-ID oder Notarisierung und garantiert keine dauerhafte Zuordnung der macOS-Netzwerkberechtigungen.

Der Betreiber hat die neue Signierungsroutine an einer Kopie der bestehenden Installation auf macOS erfolgreich getestet; der Zugriff auf die EVA-LAN-IP funktionierte danach wieder. Der native vollständige Installer-Build und die Prüfung des daraus installierten Bundles stehen noch aus. Nach Installation über Finder starten, gegebenenfalls die lokale Netzwerkberechtigung neu bestätigen, HTTP und HTTPS getrennt testen. Der Signaturmangel ist nachgewiesen; der erfolgreiche lokale Test stützt den Zusammenhang mit dem EVA-Verbindungsproblem.

Apple: https://developer.apple.com/library/archive/technotes/tn2206/ und https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy
