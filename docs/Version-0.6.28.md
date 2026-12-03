# Privacy Browser 0.6.28

- Einheitliche Verarbeitung nativer Chromium-Navigationsereignisse und älterer positionaler Event-Parameter; Haupt- und Unterframes werden ausdrücklich unterschieden.
- Skript- und XHR-Weiterleitungen behalten die exakt zugeordnete Anfrage- und Dokumentidentität über beobachtete HTTP-Redirects. Jede neue Zieladresse wird erneut nach den geltenden Regeln geprüft. Keine allgemeine Freigabe anonymer Anfragen.
- Berücksichtigung der HTTP-Methoden bei 301, 302, 303, 307 und 308. Abgelaufene, fremde oder nicht mehr zum Dokument gehörende Zuordnungen bleiben unzulässig.
- Zusätzliche Regressionstests für die Ereignisparameter, Redirect-Zuordnung, zeitverzögerte location.assign(), location.replace(), location.href und iframe-Navigation.
- Sandbox, Cookie-Partitionierung und Filterregeln bleiben unverändert.

Die GitHub-Prüfungen des ursprünglichen Korrektur-PRs waren auf Windows, Linux und macOS erfolgreich. Der neue Versionsstand muss separat gebaut und geprüft werden; die Ursache auf einer konkreten externen Webseite ist noch nicht reproduziert.
