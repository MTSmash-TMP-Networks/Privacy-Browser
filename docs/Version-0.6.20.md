# Privacy Browser 0.6.20

## Passwortmanager: Online-Banking-Anmeldung

Die bisher pauschal ausgeschlossene Bezeichnung PIN unterscheidet nicht zwischen dem regulären Anmeldepasswort und einem Einmal- oder Freigabecode. Die eng begrenzte Ausnahme unterstützt ausschließlich die exakten HTTPS-Ursprünge https://www.spk-hef.de und https://spk-hef.de, ein maskiertes PIN-Feld in einem erkannten Anmeldeformular sowie eine eindeutig zugeordnete Kontoidentität. Ein sichtbarer Anmeldename neben seiner Beschriftung kann auch ohne editierbares Benutzerfeld erkannt werden.

Autofill setzt ein zum gespeicherten Login passendes erkanntes Konto voraus; der Browser sendet das Formular nicht selbst ab. TAN, OTP, Freigabecodes, PIN-Änderungen, fremde Ursprünge, Zertifikatsausnahmen und mehrdeutige Formulare bleiben ausgeschlossen. Speicherung ausschließlich nach bestätigter Benutzeraktion im entsperrten verschlüsselten lokalen Profil. Keine neuen Netzwerkzugriffe, kein Export von Zugangsdaten.

Die Regressionstests verwenden synthetische Formulare und fiktive Zugangsdaten. Das tatsächliche dynamische Banking-Formular wurde nicht authentifiziert oder mit echten Zugangsdaten geprüft. Die Ausnahme kann bei nicht erkannten Varianten weiterhin geschlossen bleiben.
