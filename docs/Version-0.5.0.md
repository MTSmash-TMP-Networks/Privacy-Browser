# Privacy Browser 0.5.0

## Bedienung

Die Menüzeile enthält Datei, Bearbeiten, Ansicht, Chronik, Lesezeichen, Profile, Extras und Hilfe. F10 setzt den Fokus auf das erste Menü. Pfeiltasten wechseln das Menü und öffnen es. Über das Plus rechts der Tabs öffnet sich ein neuer Tab. Das Kreuz schließt den jeweiligen Tab.

Das Schild am Anfang der Adressleiste öffnet das Privacy-Dashboard. Im rechten Teil zeigt das Blattsymbol den Quelltext. Der Stern legt die aktuelle Seite im lokalen Profil ab. Der Pfeil neben der Adressleiste öffnet Videos und Downloads. F11 schaltet das Vollbild um. „Hilfe → Über Privacy Browser“ zeigt die installierte Version.

In der Lesezeichenleiste öffnet „Lesezeichen importieren…“ den Import einer lokalen HTML-Exportdatei aus einem anderen Browser. Beim ersten Speichern ein Profil erstellen oder das vorhandene Profil entsperren. Das Profilformat und der Speicherort entsprechen 0.4.0. Nach dem Sperren verschwinden die gespeicherten Links aus der Symbolleiste. Unter „Ansicht → Lesezeichen-Symbolleiste“ lässt sich die Leiste ein- und ausblenden. Bei knapper Breite öffnet der Doppelpfeil das Lesezeichenmenü.

## TMP Scraper Sender

1. Die zu indexierende Webseite im gewünschten Tab öffnen.
2. Rechts der Adresse das Spinnensymbol wählen. Im Menü stehen Empfänger und Übertragungsart.
3. „Seite jetzt senden“ überträgt den Inhalt einmalig. Das nächste Öffnen des Menüs zeigt den Ergebnistext und gegebenenfalls den HTTP-Status.
4. Bei Bedarf „Automodus für …“ anhaken. Das blaue A kennzeichnet die aktive Freigabe. Für diesen Ursprung wird eine fertig geladene, im ausgewählten Tab angezeigte Seite nach rund 1,2 Sekunden erfasst. Schema, Host und Port gehören zur Freigabe. Sie endet beim Abwählen, bei einer neuen Identität oder beim Schließen des Browsers.

Der feste Empfänger ist `http://tmp-search.de:7001/api/index_full`. Die Übertragung erfolgt in Klartext. Der Inhalt kann auch Daten einer angemeldeten Sitzung enthalten. Hauptdokumente mit erkanntem Passwortfeld werden übersprungen. Formularfelder, Skripte, eingebettete Frames und typische Token-Parameter werden beim Aufbau der Nutzlast entfernt. Das betrifft die erfasste Kopie. Der Inhalt der geöffneten Seite bleibt zur Benutzung verfügbar.

Die gesendeten JSON-Felder sind `url`, `html_content`, `text_content`, `image_urls` und `video_urls`. Die Medienlisten enthalten Links. Der Transport nutzt denselben gewählten Proxy wie die Browseridentität und eine eigene flüchtige Partition. Er sendet ohne Cookies, Authorization und Referrer. Der Empfänger kann wie bei jedem direkten Abruf die Ausgangs-IP sehen.

## Architektur und Prüfung

| Bereich | Quellort |
| --- | --- |
| Menü, Toolbar und lokale UI | engines/chromium/menus.cjs und engines/chromium/ui/ |
| Lesezeichenimport, Profil und Symbole | engines/chromium/bookmarks.cjs, profile.cjs, tools.cjs und favicon.cjs |
| Erfassung, Freigabe und Senden | engines/chromium/integrations/tmp-scraper/ |
| Desktop-Regressionsfälle | tests/browser-chrome.test.cjs und tools/test_tmp_scraper.py |
| Reproduzierbarer Updatebau und Paketvergleich | packaging/refresh.py und tools/verify_refresh.py |

Die eigene Browseroberfläche ist vom Firefox-Referenzbild abgeleitet. Die vier Installer benutzen Electron/Chromium. Ergebnisse, geprüfte Betriebssysteme und Freigabegrenzen stehen in [Pruefung.md](Pruefung.md). Bedrohungsmodell, Roadmap, Datenschutzbewertung und regulärer Upstream-Build sind in den benachbarten Dokumenten beschrieben.
