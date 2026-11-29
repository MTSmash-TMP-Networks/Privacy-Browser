# Privacy Browser 0.5.4 – Passwort-Autofill

Korrektur fuer dynamische Login-Formulare, bei denen der Benutzername eingetragen wird, das Passwort aber leer bleibt (gemeldet bei Facebook).

- Benutzername und Passwort getrennt eintragen. Nach den Events zum Benutzernamen 100 ms warten und das Formular erneut pruefen; das Passwort bleibt bis dahin im Hauptprozess.
- Native Input-Setter und Input-/Change-Events verwenden, damit reaktive Webseiten die Aenderungen verarbeiten.
- Nach der Passworteingabe 120 ms warten und das aktuelle Formular erneut pruefen. Bei einem leeren Feld hoechstens einen erneuten Versuch pro Ablauf; nach erfolgreicher Eingabe kein erneutes Autofill desselben Feldes. Maximal zwei automatische Schreibversuche pro Feldelement.
- Bei einem Wechsel des Origins, der Navigation, des Tabs oder einer Profilsperre wird der Ablauf abgebrochen. Keine automatische Ueberschreibung manuell bearbeiteter oder nichtleerer Passwortfelder. Nur HTTPS, exakter Origin, Hauptframe und eindeutig passendes Konto fuer automatisches Ausfuellen. Keine automatische Anmeldung.
- Verschluesseltes Profil und bisherige Download-Funktionen bleiben erhalten.

Tests verwenden kuenstliche lokale Anmeldedaten. Ein Live-Test bei Facebook und ein kompletter Installertest auf macOS stehen aus.
