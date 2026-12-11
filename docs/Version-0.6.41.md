# Privacy Browser 0.6.41 (Entwicklung)

## Öffentliche Nutzung und interne Indexer-Anbindung

Der lokale Archivbereich heißt Webseitenarchiv. Die eigene Suchmaschine, visuelle lokale Indexierung, lokale Bildsammlung, HTML-Export und lokale Automatik bleiben unabhängig vom internen Dienst verfügbar.

Beim ausdrücklichen Öffnen des Archivmenüs prüft der Browser den festen internen Indexierungs-Endpunkt mit einem bodyfreien OPTIONS-Aufruf. Nur eine erfolgreiche Antwort vom exakten Endpunkt, die POST im Allow-Header ausweist, gilt als verfügbar. Weiterleitungen, allgemeine Webseitenantworten, Fehler und Zeitüberschreitungen zeigen keine Serverfunktionen. Der Test verwendet dieselbe isolierte Netzwerkverbindung und Proxy-Konfiguration wie ein möglicher späterer Upload. Es werden keine Seitendaten, Cookies oder Referrer mitgesendet. Es gibt keine Erreichbarkeitsprüfung beim Browserstart oder beim gewöhnlichen Surfen.

Der interne Server, seine Adresse, die manuelle Übertragung, die Übertragung einer Bildsammlung und der Server-Automodus werden im Archivmenü nur bei erfolgreicher Prüfung angezeigt. Der Automodus muss ausdrücklich bestätigt werden. Vor einer Serverübertragung wird erneut geprüft; bei erkannter Nichtverfügbarkeit wird der Server-Automodus verworfen. Lokale Speicherung führt keine Serverprüfung durch.

Die Anzeige ist keine Authentifizierung oder Zugriffskontrolle: Netzwerkbeschränkungen, VPN und gegebenenfalls serverseitige Authentifizierung bleiben Aufgabe des Betreibers. Der fest konfigurierte Endpunkt bleibt im öffentlich einsehbaren Quellcode enthalten. Die tatsächliche Gegenstelle muss den OPTIONS-Aufruf mit Allow: POST beantworten; eine Live-Prüfung dieser internen Infrastruktur ist nicht Bestandteil der CI.

## Öffentliche Dokumentation

Das README stellt Privacy Browser als öffentlich nutzbares Open-Source-Projekt vor, verlinkt veröffentlichte Installationspakete, erklärt zentrale Funktionen und Datenschutzgrenzen und lädt zur Meldung von Störungen und Verbesserungsvorschlägen ein. Die bisherigen Versionseinträge sind in einer separaten Versionshistorie erhalten. GitHub-Issue-Vorlagen unterstützen deutsch- und englischsprachige Rückmeldungen, ohne vertrauliche Informationen anzufordern.

Neue Regressionstests prüfen die exakte OPTIONS-Antwort, Proxy-Isolation, Zeitüberschreitung, fehlende Uploads bei nicht erreichbarem Dienst und die Unabhängigkeit lokaler Erfassung. Native Plattformtests und die reale Erreichbarkeitsprüfung im internen Netz stehen noch aus.
