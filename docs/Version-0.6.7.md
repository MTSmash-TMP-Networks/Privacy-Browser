# Privacy Browser 0.6.7

- Der User-Agent trägt wieder `PrivacyBrowser/0.6.7` (aus der tatsächlichen Version erzeugt). Die zusätzliche Electron-Kennung wird entfernt, die Chromium-Version nicht erfunden. Dadurch können Webseiten das Browserprodukt wieder erkennen.
- CHIP: Die ursprüngliche Server-Weiterleitung und das native Popup werden standardmäßig beibehalten, damit erforderliche Zwischenstationen nicht übersprungen werden. Im Download-Manager sind Original-Weiterleitung und geprüftes direktes Ziel als manuelle Alternativen verfügbar.
- Eine zuvor zugelassene Hauptframe-Anfrage bleibt anhand ihrer nativen Request-ID dem aktiven Ursprungstab zugeordnet, falls Electron bei späteren Ereignissen die optionalen WebContents-Felder nicht liefert. Nur die exakte bisherige URL bzw. ein vom nativen Redirect-Ereignis gemeldetes Folgeziel ist zulässig; Regeln werden erneut angewendet. Keine Freigabe beliebiger anonymer Requests.
- Lokale Diagnose mit HTTP-Code, Antworttyp, blockierter Ressourcenart, Schutzmodus und Netzwerkfehler. Über Diagnose kopieren kann ein redigierter Bericht geteilt werden. Keine signierten URL-Parameter, Cookie-/Headerwerte oder Antwortinhalte.
- Regressionstests für Anfrage-ID und nativen Popup-Download mit mehreren Hosts. Ein echter Live-Test bei CHIP steht weiterhin aus; der Serverfehler ist noch nicht eindeutig nachgewiesen.

Signaturverfahren, Sandbox, Speicherbestätigung und Filterregeln bleiben aktiv.
