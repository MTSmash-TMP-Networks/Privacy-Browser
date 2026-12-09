# Privacy Browser 0.6.34

## Integriertes WHOIS / IP-Werkzeug

Die Adressleiste zeigt die vom Chromium-Netzwerkstack für das tatsächlich geladene Hauptdokument gemeldete IPv4- oder IPv6-Adresse (CDP `Network.responseReceived`, Zuordnung zur Hauptframe-Loader-ID). Ist keine beobachtete IP vorhanden, wird bei IP-URLs die eingegebene Adresse mit entsprechender Quellenangabe angezeigt. Andere IPs werden nicht geraten. Bei schmalen Fenstern bleibt die IP im Tooltip und im Werkzeug verfügbar. Ein Globus in der Adressleiste und der Eintrag unter Werkzeuge öffnen die Ansicht.

Die Schaltfläche „WHOIS-Daten abrufen“ fragt separat Domain- und IP-RDAP-Daten der zuständigen Register ab. Die Register werden anhand der IANA-Bootstrap-Daten gewählt (längstes DNS-Suffix bzw. längstes IP-Präfix). Nur HTTPS-Endpunkte, keine automatischen Weiterleitungen. Bei 404 für Subdomains wird mit begrenzten Eltern-Domain-Abfragen fortgesetzt. Angezeigt werden, soweit verfügbar, Registrar/Entitäten, Nameserver, Netzbereich, Land, ASN-Angaben, Status und Registrierungsereignisse sowie die RDAP-JSON-Rohdaten. Eine ASN-Angabe ist kein Live-BGP-Nachweis. Nicht alle TLDs und Register unterstützen RDAP oder geben alle Felder aus; das TMP-WHOIS-Webportal ist zusätzlich erreichbar. Für dessen Webseite wurde keine dokumentierte maschinenlesbare API bestätigt; sie wird nicht gescrapt.

Datenschutz: keine automatische externe WHOIS-Abfrage während des Surfens. Die IP-Anzeige erfolgt lokal. Erst die ausdrückliche Schaltfläche sendet öffentliche Hostnamen und IP-Adressen über eine separate flüchtige Session mit der konfigurierten Proxy-Route (oder Systemroute); keine URL-Pfade, Query-Strings, Cookies, Referer oder Login-Daten. Private/reservierte IPs und bekannte lokale Namensräume werden nicht extern abgefragt. Keine DNS-Fallback-Abfrage außerhalb der konfigurierten Route. Bei Proxy/CDN kann die beobachtete IP vom Ursprungssystem abweichen. Abruf ist begrenzt auf 15 Sekunden und 1 MiB pro Antwort. Tabwechsel, Navigation, Schließen der Ansicht oder Identitätswechsel verwerfen nicht mehr gültige Ergebnisse. Keine dauerhafte WHOIS-Historie.

Tests: private IPs, Registerauswahl, Dokumentzuordnung und isolierter Transport mit synthetischen RDAP-Antworten; nativer Loopback-UI-Test. Die Syntaxprüfung des WHOIS-Merges ist erfolgreich. Vollständige native Tests und Live-Registerabfragen stehen noch aus. Keine echten Registerergebnisse als Testnachweis behauptet.

Quellen: https://data.iana.org/rdap/ und https://www.rfc-editor.org/rfc/rfc9224.html
