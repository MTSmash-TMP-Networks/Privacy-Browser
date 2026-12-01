# Privacy Browser 0.6.24

Die native Tastatursteuerung orientiert sich an Firefox und üblichen Desktop-Browsern. Sie funktioniert im Browser-Chrome und im ausgewählten WebContentsView. F5 und Strg+R laden die Seite neu; Strg+F5 und Strg+Umschalt+R ignorieren den Cache. Auf macOS wird für die üblichen Befehlstasten die Command-Taste verwendet, Strg+Tab bleibt plattformübergreifend.

Weitere Kürzel: Alt+Links/Rechts, Alt+Pos1, F6/Strg+L, F3/Umschalt+F3, Strg+F/G, Strg+T/W, Strg+Umschalt+T, Strg+Tab/Umschalt+Tab, Strg+Bild auf/ab, Strg+1–9, Strg+P/S, Strg+D/B, Strg+Umschalt+B, Strg+H/J/U, Strg++/−/0, F10/F11, Escape. Cmd+Umschalt+H öffnet unter macOS die Chronik; Cmd+H bleibt dem Betriebssystem vorbehalten. Die Menüs zeigen Kürzel; Hilfe > Tastenkürzel enthält eine Übersicht.

Die neue Suchleiste bleibt über der Webseite sichtbar, zeigt Trefferanzahl und Position, erlaubt Groß-/Kleinschreibung und Vor-/Zurückspringen. Suchbegriffe verbleiben lokal im RAM. Tabwechsel, Navigation, Identitätswechsel und Schließen der Suche beenden die Suchsitzung. Keine automatische Auswahlaktivierung.

Bis zu 20 bewusst geschlossene Tabs können innerhalb derselben laufenden Identität anhand ihrer geprüften Webadresse wieder geöffnet werden; keine Wiederherstellung von POST-Daten, Formularzustand, Tab-Historie oder URLs mit erkannten sensitiven Parametern. Löschen der Chronik, Identitätswechsel oder Browserende verwerfen diese Liste. Keine neue dauerhafte Speicherung. Strg+S verwendet die vorhandene lokale MHTML-Dateiauswahl.

Normale Eingabe, IME, AltGr, native Textbearbeitung und Spielsteuerung bleiben unberührt, außer den ausdrücklich reservierten Browserkürzeln. Die Wiederholungsfunktion öffnet nicht unbegrenzt neue Tabs oder Dialoge. Keine globalen System-Shortcuts, kein Öffnen beliebiger lokaler Dateien und keine Entwicklerwerkzeug-Freigabe. Die Plattform-CI muss die native Bedienung bestätigen. Der native Desktop-Test prüft F5, Strg+F5, Seitensuche und Trefferwechsel, Tabwechsel, Öffnen/Schließen/Wiederöffnen und das Verwerfen geschlossener Tabs beim Identitätswechsel.

## CI-Korrektur vor Veröffentlichung

Die erste Prüfung bestand 173 von 174 Unit-Tests. Der isolierte Menü-Test besitzt absichtlich kein globales `process`-Objekt. Die Plattformkennung wird jetzt wie die Sprache explizit vom vertrauenswürdigen Hauptprozess an das Menü übergeben. Der Regressionstest kontrolliert die Windows-, Linux- und macOS-Beschriftungen und die Befehle für normales sowie cachefreies Neuladen. Keine Lockerung der Sandbox oder Testisolierung. Die native Desktop-Matrix muss erneut laufen.
