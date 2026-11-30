# Privacy Browser 0.6.10

## TMP Scraper Sender – Bildsammlung

1. Ein öffentliches Instagram-Profil oder einen Beitrag öffnen.
2. Über das Spinnensymbol rechts der Adressleiste **Bilder sammeln (Scrollen/Galerien)** wählen. Der Automodus für den aktuellen Ursprung wird deaktiviert.
3. Langsam scrollen und Galeriebilder selbst nacheinander öffnen. Der Zähler zeigt die im aktuellen Tab erkannten unterschiedlichen Bild-URLs. Bereits erfasste URLs bleiben auch nach Entfernung der DOM-Elemente erhalten. Ein innerhalb desselben Dokuments geöffnetes, auf dem Ausgangsprofil bereits erkanntes Instagram-Posting kann mit erfasst werden; zum Senden zum Ausgangsprofil zurückkehren.
4. **Sammlung an TMP Scraper senden** wählen und bestätigen. Der kompakte HTML-/Textinhalt der Ausgangsseite und die gesammelten Bild-URLs werden über das bestehende Indexer-Schema übertragen.

Maximal 1024 unterschiedliche URLs und ca. 1 MiB URL-Daten, höchstens zehn Minuten. Die Liste bleibt im Arbeitsspeicher, nicht im Profil oder Verlauf. Tabwechsel, vollständige Navigation, Identitätswechsel, sensible Seite und Zeitlimit verwerfen die Sammlung. Keine automatisch geöffneten Posts, keine privaten API-Aufrufe, kein Zugriff auf nicht bereitgestellte Medien, keine zusätzlichen Netzwerkabrufe. Es werden vorhandene DOM-Referenzen gescannt (ca. alle 900 ms); sehr kurze Anzeigezeiten, nicht dargestellte Bilder und unterschiedliche CDN-Varianten können weiterhin zu fehlenden Bildern bzw. mehreren URLs desselben Bildes führen. Das ist kein vollständiger Instagram-Kontodownload. Bestehende Filter für Zugangsdaten und Signaturparameter gelten weiter. Der HTTP-Empfänger erhält wie bisher nur nach Freigabe den Export; öffentliche Inhalte verwenden. Bilddateien werden nicht binär übertragen; der Indexer muss die Bild-URLs selbst verarbeiten können.

Kompakter Einzelexport und visuelle Momentaufnahme bleiben außerhalb der Sammlung unverändert. UI, Navigation und Original-Logo aus 0.6.9 bleiben erhalten.
