# Schnittstellen und Einstellungen · 0.5.1

Der C++17-Kern in `core/policy.hpp` entscheidet über Ressourcenklassen, Sperrgründe und die strengen Headerregeln. Der Adapter in `engines/gecko/extension/adapter.js` interpretiert dieselben generierten Tabellen für beide Engines. Im Alltagsmodus erhält die jeweilige Engine Cookie-Header einschließlich Secure, HttpOnly, SameSite und Partitioned unverändert. Normale bedingte Schreiboperationen behalten If-Match und vergleichbare Vorbedingungen. Bereits vom Server gesendete CSPs gelten zusätzlich.

| Feld | Gültige Werte und Wirkung |
| --- | --- |
| mode | balanced, strict oder isolated. Der Startwert balanced erlaubt Anwenderskripte, CDNs, Worker, Formulare und Medien. |
| blocked / trackers | Je Zeile ein exakter Host. Die eingebauten Listen erkennen auch Subdomains. Explizite Sperren haben Vorrang. |
| pairs | Je Zeile Haupt-Origin, Leerzeichen und Skript-Origin. Ein eingebauter Tracker darf im Alltagsmodus nur als Skript des explizit gewählten HTTPS-Paars laden. Andere Ressourcentypen bleiben den allgemeinen Regeln unterworfen. |
| isolated / active | Hosts mit Scriptsperre bzw. exakte HTTPS-Origins mit eigenen Skripten im isolierten Modus. Im Gecko-Dashboard editierbar. |
| identity | uniform, session oder site. Zufällige User-Agent-Header werden auf scriptlose Dokumente begrenzt. Für aktive Webanwendungen bleibt die Engine-Kennung stimmig. |
| proxies | Chromium. Bis zu 16 SOCKS5-Endpunkte mit Port. Der Elternprozess übernimmt eine vollständige, syntaktisch gültige Liste und wechselt die Sitzung. Gecko erhält seine Liste vom Starter. |
| audio | Chromium. Exakte HTTPS-Ursprünge ohne Pfad, je Zeile einer. Eine Änderung erstellt die Seitenansichten neu. Die flüchtige Cookie-Partition bleibt erhalten. |
| minutes | Chromium. 0 für manuell, alternativ 15, 30 oder 60 Minuten bis zum nächsten Wechsel. |

Die privilegierte Chromium-Schnittstelle prüft Absender, URL und Hauptframe. Die lokale Oberfläche verwendet init, snapshot, go, new, select, close, back, next, reload, panel, save, rotate, find, print und die Zoom-Befehle. Das Gast-Preload begrenzt Weboberflächen. Es stellt Webseiten keine IPC-Funktion bereit. Der Editor validiert Konfigurationen vor der Übernahme. Webziele erhalten keine Möglichkeit, den Netzwerkausgang oder die Browseridentität zu wechseln.

**Regelpakete.** Der Build-Import unterstützt den deklarativen MV3-Teil declarativeNetRequest mit block und requestDomains. Einträge wirken für die Domain und ihre Subdomains. JavaScript, zusätzliche Berechtigungen, umgeleitete Requests, dynamische Regeln und nicht geprüfte Archivdateien werden abgewiesen. Das Werkzeug verlangt SHA-256, Reviewer und für die Einbindung Herkunft sowie Lizenz. Es gibt keinen Add-on-Marktplatz.

```sh
python3 tools/review_addon.py regeln.zip --sha256 "$REGEL_SHA256" --reviewer "$PRUEFER"
python3 tools/review_addon.py regeln.zip --sha256 "$REGEL_SHA256" --reviewer "$PRUEFER" --license MIT --source "$QUELL_URL" --apply
```

Der Import ersetzt die eingebaute Sammlung im Quellbaum. Erst ein neuer Build verteilt sie. Der Prüfer kontrolliert Autor, Lizenz, Domaininhalt, Fehlblockierungen und die Auswirkung auf Wiedererkennbarkeit. Das Feld reviewer dokumentiert die Angabe des Build-Verantwortlichen und authentifiziert diese Person nicht.


## Sammlung, Quelltext und Downloads

Die Befehlsgruppe tool.* ist ausschließlich an den Hauptframe der lokalen Oberfläche gebunden. tool.list liefert für gespeicherte Logins nur Kennung, Nutzername und Ursprung. tool.fill erfordert eine lokal gewählte Kennung und prüft den aktuellen HTTPS-Ursprung erneut innerhalb der isolierten Ausführung. Der optionale Gäste-Kanal login-candidate kann einen unbestätigten Vorschlag für den tatsächlichen Hauptframe liefern. Er kann das Profil weder lesen noch öffnen. Der Gäste-Kanal login-form-ready meldet nur, dass ein Anmeldefeld sichtbar ist. Der Elternprozess entscheidet bei entsperrtem Profil, aktivierter Funktion, aktivem Tab und exakt passendem HTTPS-Ursprung, ob ein eindeutig zugeordnetes Konto automatisch ausgefüllt wird. tool.passwordOption steuert autoFill und savePrompts; tool.confirmLogin und tool.dismissLogin verlangen die Kennung des aktuellen Vorschlags.

tool.list für source beantwortet die tatsächlich geladene Hauptnavigation. Eine verlorene Antwort ergibt eine Fehlanzeige. tool.list für videos liefert erkannte, sitzungsgebundene IDs. tool.download verwendet eine gewählte ID und den nativen Speicherdialog. tool.finish schließt einen Livemitschnitt ab, tool.cancel verwirft ihn. Teilstücke werden erst nach vollständiger Verarbeitung am Zielnamen veröffentlicht.

## Toolbar und Sender

Die lokale Shell öffnet Menügruppen mit `menu.<gruppe>`. Sie meldet die Höhe der Leisten über `toolbar.height`. Der Hauptprozess begrenzt diese Angabe auf 84 bis 170 logische Pixel. `tool.importBookmarks` öffnet den lokalen HTML-Dateidialog für ein entsperrtes Profil. `snapshot` enthält sichtbare Lesezeichen, aktive Tab-ID und den Status des Senders. Privilegierte Befehle akzeptieren ausschließlich die Hauptseite der internen Shell.

Der Sendevertrag ist ein HTTP-POST an `http://tmp-search.de:7001/api/index_full` mit `Content-Type: application/json`. Die fünf Felder sind `url`, `html_content`, `text_content`, `image_urls` und `video_urls`. Die beiden Medienfelder sind Arrays von HTTP(S)-Adressen. Eine 2xx-Antwort meldet Erfolg. Auftrags- oder HTTP-Fehler erscheinen im Plugin-Menü. Ein Tab- oder Identitätswechsel verwirft ausstehende Aufträge. Der Hauptprozess akzeptiert für diesen Dienst keine von einer Webseite eingegebene Zieladresse.

### Instagram- und Facebook-Kandidaten

`tool.list('videos')` liefert Einträge mit `kind: "meta"`, lokaler Auswahl-ID, Anzeigetitel, Plattformhost und Schutzstatus. Der Aufruf `tool.download(id)` öffnet den bestehenden Systemdialog. Medienadressen, signierte URL-Parameter und Inline-Manifeste verbleiben im Hauptprozess. Ein Player mit `kind: "record", whole: true` lässt sich als ganzer Clip in Echtzeit speichern. Ein Wechsel auf einen anderen Reel-Permalink entwertet die vorherigen IDs.
