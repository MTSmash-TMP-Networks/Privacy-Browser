# Privacy Browser 0.6.17

## Website-Symbole (Favicons)

- Tab-Symbole werden aus den vom Dokument angegebenen Icon-URLs oder dem üblichen /favicon.ico ermittelt. Bereits geladene Bildressourcen werden zuerst verwendet, auch von der Website angegebenen CDN-Adressen.
- Bei Bedarf lädt ein normales Bild im isolierten Seitenkontext das Symbol. Bestehende Proxy-, Tracking- und Sicherheitsregeln gelten weiter. Kein externer Favicon-Dienst, keine Requests aus der vertrauenswürdigen Browser-Oberfläche. Nur kleine Rasterbilder gelangen in die UI; SVG kann nur dann angezeigt werden, wenn Chromium es im Gast erfolgreich als Bild in PNG rasterisiert.
- Tab-/Navigationswechsel verwerfen veraltete Ergebnisse. Für nicht zugängliche oder nicht unterstützte Symbole bleibt das neutrale Globus-Symbol erhalten. Neue Lesezeichen übernehmen das Tab-Symbol im bisherigen Größenlimit.

## Standardbrowser

Unter Extras → Als Standardbrowser festlegen… wird der Nutzer um eine ausdrückliche Entscheidung gebeten. Unter Windows öffnet sich die Standard-Apps-Auswahl; der NSIS-Installer registriert eigene per-user HTTP-/HTTPS-Capabilities und ProgID, ohne UserChoice zu ändern. Unter Linux werden die registrierte Desktop-Datei und beide URL-Schemata über xdg-utils gesetzt und überprüft. Unter macOS wird der installierte äußere App-Bundle als HTTP-/HTTPS-Handler registriert; die Systemeinstellungen bleiben für die Auswahl zuständig. Der native Launcher nimmt initiale Apple-Event-URLs entgegen und gibt nur Web-URLs an den unveränderten, hashgeprüften Electron-Runtime weiter. Weitere vom System an Electron gelieferte open-url-Ereignisse werden als Tabs geöffnet. Externe Links können je nach Betriebssystem eine weitere Browser-Instanz starten; die lokale Dateiassoziation für HTML bleibt unverändert.

Neue Tests: sichere Icon-Kandidaten, vorhandene CDN-Ressourcen, sichtbares Tab-Icon im nativen Desktop-Test, ausdrückliche Standardbrowser-Auswahl und URL-Filter. Die tatsächliche OS-Registrierung und das Öffnen externer Links unter macOS/Windows/Linux müssen in den installierten Paketen praktisch geprüft werden. Keine automatische Umstellung bei Installation oder Start.
