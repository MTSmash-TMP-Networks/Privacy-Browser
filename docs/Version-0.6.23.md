# Privacy Browser 0.6.23

## PDF-Anzeige im Browser

Chromium bringt bereits einen lokalen PDF-Viewer mit. Seit Electron 41 wird dessen PDF-Komponente innerhalb desselben WebContents in einem isolierten Unterframe angezeigt. Der Browser erlaubte bisher weder die internen Viewer-Ressourcen noch dessen Frame-Navigation.

- Eingebauter Chromium-Viewer für HTTP(S)-Antworten mit eindeutigem PDF-MIME-Typ und ohne Attachment-Header; die ursprüngliche Adresse bleibt erhalten. Keine zusätzliche Installation, kein Online-Konverter und keine Weiterleitung an einen fremden Dienst.
- Gezielte Ressourcenfreigabe ausschließlich in einem lebenden Tab, nachdem eine passende Inline-PDF-Antwort erkannt und die normale Netzwerkprüfung bestanden wurde. Nur die feste Chromium-PDF-Komponente und deren notwendige statische UI-Ressourcen werden zugelassen. Top-Level-Navigation zu internen Protokollen, andere Erweiterungen, lokale Dateizugriffe und neue Berechtigungen bleiben gesperrt.
- Der vom Browser hinzugefügte strenge Frame-CSP erlaubt die native Viewer-Komponente ausschließlich für die bestätigte PDF-Antwort; vom Server vorgegebene CSP-Header bleiben erhalten. HTML-Regeln und die Sandbox bleiben unverändert.
- Ausdrücklich als Download ausgelieferte PDFs werden nicht umgeschrieben. PDF-Blob-Downloads aus dem eingebauten Viewer werden nur bei bestätigtem PDF-Tab, exakt passender Komponenten-ID und PDF-MIME akzeptiert.
- Neue Unit-Tests für MIME/Attachment-Erkennung und die enge Protokollfreigabe; echter Desktop-Test mit einem lokal erzeugten PDF-Dokument ohne Dateiendung, Prüfung des Viewer-Frames und abgeschlossenen Ladens sowie eines expliziten PDF-Attachment-Downloads.
- Schwerpunkt dieses Updates: direkte HTTP(S)-PDF-Links. Eingebettete PDFs sind weiterhin von den Regeln der umgebenden Webseite abhängig; lokale file:-Dateien und reine Blob-/Data-PDF-Navigation sind nicht Gegenstand dieses Updates. Die plattformübergreifende CI und praktische Viewer-Bedienung müssen das Verhalten bestätigen.
