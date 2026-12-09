# Privacy Browser 0.6.35

## Native Chromium-Entwicklerwerkzeuge

Öffnen bzw. schließen über Werkzeuge > Entwicklerwerkzeuge, F12, unter macOS ⌥+⌘+I und unter Windows/Linux Strg+Umschalt+I. Rechtsklick auf ein Element > Element untersuchen öffnet den nativen Elementinspektor. Verschobene Tabs erhalten zusätzlich eine DevTools-Schaltfläche und unterstützen die gleichen Tastenkürzel. Die Werkzeuge erscheinen bewusst als separates natives Fenster, damit das WebContentsView-Layout unverändert bleibt.

Die vollständige integrierte Chromium-DevTools-Oberfläche stellt unter anderem Elemente/CSS, Konsole, Netzwerk, Quellen/Debugger, Speicher und Performance bereit. Die Oberfläche bleibt an das konkrete Webseiten-WebContents gebunden; privilegierte Browseroberflächen (einschließlich Profil/Vault und About-Fenster) behalten `devTools:false`. Kein Remote-Debugging-Port und keine zusätzliche Web-API für Webseiten. Bestehende Sandbox-, Node-, Kontextisolierungs-, Proxy- und Netzwerkfilter-Konfiguration bleibt bestehen.

Wichtig: Die interne CDP-Sitzung wird bereits für Schutzmaßnahmen und lokale Werkzeuge verwendet. Electron dokumentiert mögliche Trennung beim Öffnen von DevTools. Ein unerwarteter Verlust der internen Sitzung sperrt deshalb den Tab, stoppt ihn und schließt ihn, statt unbemerkt mit reduzierten Schutzmaßnahmen weiterzulaufen. Der native Regressionstest muss belegen, dass die echte DevTools-Oberfläche geladen wird und die interne CDP-Verbindung beim Öffnen und Schließen bestehen bleibt. Entwicklereingriffe (z. B. JavaScript in der Konsole oder Geräte-/Netzwerkemulation) können bewusst Seitenzustand und Datenschutzeigenschaften verändern; keine Anonymitätsgarantie während solcher Eingriffe. Die App startet ohne geöffnete DevTools.

Tests: Tastenkürzel, Kontextmenü, Zielprüfung, Abbruch bei Debuggerverlust und native Frontend-/CDP-Prüfung. Die Syntaxprüfung des Merges ist erfolgreich. Native Tests stehen noch aus; die Integration ist noch nicht veröffentlicht.

Referenz: https://www.electronjs.org/docs/latest/api/debugger/ und https://www.electronjs.org/docs/latest/api/web-contents/#contentsopendevtoolsoptions

## Korrektur des nativen Frontend-Starts

Der erste macOS-Test nach der Korrektur der Einstellungsprüfung bestand alle bisherigen Browser-Funktionstests; das DevTools-Frontend selbst wurde jedoch durch den Sitzungsfilter mit ERR_BLOCKED_BY_CLIENT blockiert. Electron 45.5.0 erzeugt das native verwaltete Entwickler-WebContents in derselben BrowserContext-Sitzung wie den inspizierten Tab. Daher wird beim ausdrücklich angeforderten Start das native Remote-WebContents an genau den ausstehenden Tab gebunden. Nur lokale GET-Ressourcen unter devtools://devtools/bundled/ sind für dieses Frontend zulässig. Keine generelle Ausnahme für Webseiten, keine Freigabe externer DevTools-Downloads und keine Änderung der bisherigen Netzwerkfilter für normale Tabs. Der Browser überprüft weiterhin die interne CDP-Sitzung und beendet einen fehlgeschlagenen Frontend-Start nach 15 Sekunden. Die neuen isolierten Policy-Tests und der bestehende native DevTools-Test müssen bestanden werden; nativer Wiederholungstest noch ausstehend.
