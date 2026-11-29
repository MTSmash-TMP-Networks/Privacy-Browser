# Privacy Browser 0.6.5

## Persönliche Startseite

Nach Entsperren des Profils ist die lokale Startseite mit Suchfeld und bis zu zwölf vorhandenen Lesezeichen verfügbar. Unter Profile → Profil kann eine eigene HTTP(S)-Startadresse gespeichert werden. Optional wird sie bei Entsperrung eines leeren Tabs und beim Öffnen neuer Tabs automatisch geladen. Eine bereits geöffnete Webseite wird beim Entsperren nicht überschrieben. Die Home-Taste öffnet die gespeicherte Startseite in einem neuen Tab. Leere Adresse bedeutet lokale Startseite. Die Einstellung liegt im verschlüsselten Profil; gesperrte Profile zeigen keine persönlichen Schnellzugriffe. Das vorhandene Profilformat bleibt kompatibel.

## HTML-Analyse

Extras → HTML-Analyse oder Sammlung → HTML-Analyse: lokale Analyse des aktuellen Hauptdokuments mit Elementstatistik, Titel, Sprache, Dokumenttyp, Beschreibung, Überschriften, Links (ohne Query und Fragment), Ressourcen-Ursprüngen und Formular-/Passwortfeld-Anzahl. Der CSS-Selektor-Inspektor unterstützt einfache Tags, IDs, Klassen und Kombinatoren und zeigt Trefferanzahl sowie ausgewählte berechnete CSS-Eigenschaften. Original-Quelltext bleibt separat verfügbar. Keine beliebige JavaScript-Konsole, keine HTML-Ausführung im Browser-Chrome, kein Abruf zusätzlicher Ressourcen. Analyse auf 20.000 Elemente begrenzt; keine iframes oder Shadow-DOM-Inhalte. Berichte werden nicht gespeichert oder übertragen; sichtbare Überschriften/Linkpfade können persönliche Inhalte enthalten. Die Ergebnisse sind eine Momentaufnahme, kein vollständiger HTML-Validator oder Sicherheitsaudit.

## Veröffentlichung

Enthält alle Änderungen von 0.6.4. Verbesserte NSIS-Pfadprüfung für Windows-CI. Bestehendes Profil, Signaturverfahren und installierte Update-Schlüssel bleiben erhalten. Vor Veröffentlichung müssen die Plattform-Builds und die neuen Tests erfolgreich sein.
