# Privacy Browser 0.5.1

Die vier Chromium-Installer enthalten die neue Videoerkennung für Instagram und Facebook. Die bestehende Mozilla-ähnliche Browserleiste bietet den Downloadpfeil weiterhin rechts neben der Adresse. Alternativ öffnet Strg+J beziehungsweise Cmd+J die Videoliste.

## Bedienung

1. Das Reel oder Video im Browser öffnen. Beiträge mit eingeschränkter Sichtbarkeit erfordern die übliche Anmeldung und eine Berechtigung zur Wiedergabe.
2. Den Downloadpfeil anklicken. Wenn noch kein Treffer erscheint, das Video kurz abspielen und in der Liste „Erneut suchen“ wählen.
3. Beim gewünschten Instagram- oder Facebook-Eintrag „Herunterladen“ wählen und den Dateinamen bestätigen. Den Tab bis „Gespeichert“ auf dem Beitrag lassen. Der Browser führt getrennt gelieferte Ton- und Bildspuren in einer MP4-Datei zusammen.
4. Bietet ein Player ausschließlich eine abspielbare Quelle, „Wiedergabe speichern“ wählen. „Gesamter Clip in Echtzeit“ startet am Anfang und schließt die WebM-Datei am Videoende. „Ab aktueller Position“ bezeichnet die vorhandene Aufnahmefunktion für andere Player oder Livestreams.

In einem Feed können mehrere Beitragsnamen erscheinen. Das Öffnen des einzelnen Beitrags über seine Adresse schränkt die Auswahl ein. Wenn eine Adresse abgelaufen ist, die Beitragsseite neu laden und erneut suchen. Bei „Geschützter Inhalt“ bietet die Oberfläche keinen Speicherauftrag an.

## Technischer Umfang

| Eingang | Verarbeitung |
| --- | --- |
| Instagram-Beiträge, Reels und Videokarussells | Liest die im Dokument oder in bereits empfangenen Antworten gelieferten Video-Versionen. Ordnet Shortcodes und numerische Medienkennungen dem Beitrag zu. |
| Facebook-Reels, Video-Seiten und Watch | Erkennt direkte Medienadressen, aktuelle und ältere Wiedergabefelder sowie Inline-DASH, verlinkte DASH-Manifeste und HLS-Listen. |
| Adaptive Medien und Teilantworten | Verarbeitet die Wiedergabeliste, holt die zugehörigen Spuren und schreibt ein lokales MP4. Bytebereiche werden geprüft. Sonstige signierte Abfrageparameter behalten Schreibweise und Reihenfolge. |
| Mehrere Quellen eines Videos | Bei einem abgelaufenen oder unbrauchbaren Format versucht der Browser die nächste bereits gelieferte Alternative desselben Eintrags. Eine vollständige Zieldatei entsteht erst nach erfolgreicher Verarbeitung. |
| Undurchsichtiger Player | Die WebM-Option gilt für ein zugängliches, ungeschütztes Videoelement. Für einen ganzen Clip muss die Wiedergabe zum Anfang springen können. Die Anwendung erfasst ausschließlich die Player-Ausgabe. |

Die Zuordnung und der Transfer laufen im lokalen Browser. Sie verwenden keine Download-Website, zusätzlichen Dienst oder separaten Zugangsschlüssel. Der Export verwendet den Netzausgang des Tabs. Ein Identitäts- oder Dokumentwechsel beendet einen laufenden Auftrag. Videoadressen und Authentisierungsdaten erscheinen nicht in der Listenansicht.

Die Parser orientieren sich an öffentlich nachvollziehbaren Wiedergabefeldern. Die Umsetzung im Projekt verwendet die bereits mitgelieferten Medienbibliotheken. [Instagram-Formatreferenz](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/instagram.py) · [Facebook-Formatreferenz](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/facebook.py)

Prüfbefunde und die Grenzen der Live-Abnahme stehen im [Prüfbericht](Pruefung.md). Die [Build-Anleitung](Build.md) enthält den Aufruf für den lokalen HTTPS-Test mit zwei Plattform- und zwei Medienserver-Ursprüngen.
