# Privacy Browser 0.6.30 (Entwicklung)

## Passwortimport

In der entsperrten Passwortverwaltung steht `Passwörter importieren (CSV)` zur Verfügung. Firefox-Exporte aus `about:logins` und Chrome-Exporte aus dem Google Passwortmanager werden anhand der Spalten `url`, `username`, `password` erkannt. Zusätzliche Exportspalten wie Name, Notiz, GUID und Zeitstempel werden ignoriert. UTF-8, BOM, Anführungszeichen, Kommas und Zeilenumbrüche in Feldern werden unterstützt.

Die Datei wird ausschließlich lokal im Hauptprozess gelesen. Nach einer Bestätigung mit Stückzahlen werden die neuen Einträge in einer Transaktion in das bestehende AES-256-GCM-verschlüsselte Profil übernommen. Die UI erhält nur die Ergebniszahlen. Keine Überschreibung vorhandener Konten: gleicher HTTPS-Origin und Benutzername mit abweichendem Passwort wird als Konflikt gezählt; identische Einträge werden übersprungen. Bei mehrfach vorkommenden neuen Konten bleibt der erste gültige Eintrag. Nicht unterstützte Origins, darunter HTTP und Android-App-URLs, sowie Firefox-HTTP-Authentifizierungsrealms, werden übersprungen; das bestehende HTTPS-Autofill-Modell bleibt unverändert. Beschädigte CSV-Syntax führt zum Abbruch. Grenzen: 8 MiB, 50.000 Zeilen und die vorhandene Profilkapazität von 1.500 Logins bzw. 12 MiB. Bei einer zwischenzeitlichen Profilsperre wird nicht importiert.

Die ursprüngliche CSV bleibt unverändert und enthält weiterhin Klartextpasswörter. Nach erfolgreicher Übernahme löschen und nicht versenden. Die Importfunktion unterstützt keine Passkeys, Browser-Cookies oder Passwortnotizen. Keine automatische Übernahme aus den fremden Browserprofilen.

Neue Tests verwenden ausschließlich synthetische Zugangsdaten. Die Quellversion und Veröffentlichung werden erst nach Prüfung angehoben.
