# Privacy Browser 0.6.32

## macOS: Zugriff auf interne IP-Adressen

Das äußere macOS-App-Bundle enthält nun `NSLocalNetworkUsageDescription`, bevor es gegebenenfalls signiert wird. Die gepinnte Electron.app bleibt unverändert. Der native Build prüft die neue Info.plist mit plutil. Bei einer fehlgeschlagenen Navigation zu einer privaten oder Link-Local-IP und einem passenden Netzwerkfehler zeigt die Oberfläche unter macOS einen Hinweis auf die lokale Netzwerkberechtigung. Der Hinweis ist keine sichere Diagnose einer verweigerten Berechtigung; auch Routing, VPN, Proxy, Firewall oder ein nicht erreichbarer Server kommen infrage.

Unter Systemeinstellungen > Datenschutz & Sicherheit > Lokales Netzwerk den Zugriff für die App erlauben und den Browser neu starten. Falls nötig, unter macOS 27.2+ den alten Eintrag entfernen und den Zugriff erneut bestätigen. Apple empfiehlt eine Apple-ausgestellte Code-Signatur für zuverlässige Zuordnung dieser Berechtigung. Die bestehende optionale Developer-ID-Signierung und die Integritätsprüfung des Pakets bleiben unverändert. Es wird keine Berechtigung automatisch erteilt, kein Proxy umgangen und kein TLS- oder Chromium-Sicherheitsmechanismus abgeschaltet.

Ein realer Test erfordert die installierte App, gestartet aus Finder, und eine tatsächlich erreichbare LAN-IP außerhalb von Loopback. HTTP und HTTPS getrennt testen, bei selbstsigniertem TLS die explizite Warnung bestätigen. Ein erfolgreicher CLI-/Loopback-Test beweist keine funktionierende macOS-Netzwerkberechtigung. Die konkrete Ursache des gemeldeten Fehlers ist noch nicht bestätigt; Der native LAN-Test und die vollständige Release-Prüfung stehen noch aus.

Apple TN3179: https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy
