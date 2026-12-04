# Privacy Browser 0.6.31

## Zertifikatsausnahmen

Der native Zertifikatsdialog wartet nicht mehr auf eine erfolgreiche UI-Benachrichtigung, um die Chromium-TLS-Entscheidung abzuschließen. Identische gleichzeitige Anfragen für denselben Tab, dieselbe Navigation, denselben HTTPS-Origin, Fehler und Zertifikatsfingerabdruck teilen sich einen Dialog; andere Anfragen erben keine Zustimmung. Fehler beim Öffnen des Dialogs und veraltete Navigationsentscheidungen führen zur Ablehnung. Falls der native Fingerabdruck fehlt, kann er aus dem gelieferten X.509-Zertifikat abgeleitet werden.

Die Ausnahme bleibt ausdrücklich zustimmungspflichtig und sitzungsgebunden. Nur die bereits unterstützten Zertifikatsfehler (unbekannte Autorität, Namensabweichung, ungültiger Gültigkeitszeitraum) sind zulässig; kein globales Abschalten von TLS-Prüfungen. Autofill und Speicherung von Website-Sitzungen für unsichere Hosts bleiben gesperrt.

Regressionstests für die Callback-Abwicklung und native Dialogfehler wurden ergänzt. Die Syntaxprüfung des Korrektur-PR war erfolgreich. Der native macOS-Test mit einem ungültigen Zertifikat und die Release-Prüfung stehen noch aus; die konkrete Ursache des gemeldeten Mac-Fehlers ist nicht abschließend bestätigt.
