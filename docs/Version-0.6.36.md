# Privacy Browser 0.6.36 (Entwicklung)

## Einheitliches TMP Networks Corporate Design

Die bisherige, bereits etablierte TMP Networks Werkzeugbibliothek bildet die Grundlage für die gesamte browser-eigene Chromium-Oberfläche. Das zentrale lokale Stylesheet `tmp-theme.css` definiert Marineblau, Blau/Cyan, helle und dunkle Flächen, Textfarben, Hover- und Fokuszustände. Die System-Erscheinung bestimmt weiterhin Hell/Dunkel. Der originale lokale TMP Networks Schriftzug wird ohne Änderung der Bilddatei in der Titelleiste, auf der Startseite, in den Werkzeugen, im Datenschutz-Dashboard sowie in abgetrennten und About-Fenstern verwendet. Der Browsername und das Programmsymbol bleiben erhalten.

- Tabs, Menüleiste, Adressfeld, Vorschläge, Lesezeichenleiste, Anmeldehinweis und Seitensuche übernehmen die einheitliche Farbwelt.
- Die lokale Startseite erhält einen TMP Markenbereich und einheitliche Such- und Favoritenkarten.
- Datenschutz-Einstellungen und Statistikwerte werden als übersichtliche Karten dargestellt.
- Chronik, Passwörter, Downloads, WHOIS/IP, Quelltext, HTML-Analyse, Videos und Profil verwenden dieselben zentralen Farbvariablen.
- Abgetrennte Tabs und das Über-Fenster passen sich ebenfalls an den Systemmodus an.

Das Design wird ausschließlich im vertrauenswürdigen lokalen UI-Protokoll bereitgestellt. Keine externen Fonts, Bilder oder zusätzliche Netzwerkfreigaben. Kein CSS wird in besuchte Webseiten injiziert. Native Betriebssystemmenüs, Dateidialoge und die Chromium DevTools behalten ihre eigene Oberfläche; sie werden nicht durch Browser-CSS umgestaltet. Netzwerk- und Schutzlogik sowie Release-Signierung bleiben unverändert.

Die nativen Regressionstests prüfen das Laden des Originalschriftzugs, die zentralen CSS-Variablen, das Startseitenlayout, die Titelleiste, das Dashboard sowie About- und abgetrennte Fenster. Die tatsächliche visuelle Kontrolle und der native Testlauf stehen noch aus; die Integration wurde noch nicht veröffentlicht.
