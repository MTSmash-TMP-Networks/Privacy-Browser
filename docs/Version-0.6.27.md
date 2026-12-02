# Privacy Browser 0.6.27

- Firefox-ähnliches rotierendes Ladesymbol im Favicon-Platz jedes Tabs (auch in Hintergrundtabs). Nach Ende, Abbruch oder Fehler einer tatsächlichen Chromium-Navigation wieder das normale Seitensymbol. Auch in herausgezogenen Fenstern sichtbar. Helle/dunkle Darstellung, barrierefreie Ladeinformation und statisches Symbol bei reduzierter Bewegung.
- Tab-Elemente anhand der nativen Tab-ID wiederverwenden: Titel, Route, Ladeanzeige und Favicon aktualisieren, ohne die Tab-Leiste neu aufzubauen. Feste Icon-Breite, stabiler Fokus und Drag-Gesten. Browser-Chrome-Zustände in festen kurzen 16-ms-Fenstern bündeln, ohne die autoritative Snapshot-API zu verzögern. Keine periodische JS-Animation oder zusätzlichen Webanfragen.
- Same-Document-Navigationen verändern nicht mehr die Größe aller WebContentsViews. Identische History-Routen werden nicht erneut als Besuch erfasst. Verborgene Werkzeugansicht wird nicht bei jedem SPA-Routenwechsel neu aufgebaut.
- Optional gespeicherte Chronik: sofortige Anzeige in RAM; verschlüsselte SQLite-Transaktionen für kurze Bursts bündeln (200 ms, maximal 64 Operationen). Chronik wird bei regulärer Sperre, Identitätswechsel, Beenden, Löschen und Deaktivierung synchron fertiggeschrieben. Ein unerwarteter Prozessabsturz kann die letzten noch nicht gespeicherten Chronikeinträge verlieren. Keine Änderung der Verschlüsselung oder Zugangsdaten.
- Sicherheits-, Netzwerk- und Sitzungsregeln unverändert. Rein anwendungsinterne AJAX-Arbeit ohne echte Chromium-Ladenavigation löst bewusst keinen permanenten Spinner aus; regelmäßiges Hintergrund-Polling darf keinen scheinbar endlosen Ladevorgang anzeigen.

Die genaue Ursache eines Hängers auf einer realen Webseite kann ohne Performance-Profil nicht bestätigt werden. Die Änderungen beseitigen konkrete browserinterne Mehrarbeit bei JavaScript-Routenwechseln.

Regressionen: realer, kontrolliert verzögerter Loopback-Download mit Ladeindikator im Vorder- und Hintergrundtab, Rückkehr zum Favicon ohne Austausch des Tab-DOM, Ladeabbruch im separaten Fenster; Burst von SPA-Routen ohne erneuten Tab-Aufbau; deterministische Tests für Zustandsbündelung und Chroniktransaktionen einschließlich Sperren, Löschen und Opt-out.

Nachprüfung: native Adressleisten- und Tab-Drag-Tests warten auf die tatsächliche fokussierte Browser-Oberfläche und die richtige native Tab-ID, nicht nur den sofort verfügbaren Snapshot. Ein fehlgeschlagener Drag protokolliert ausschließlich begrenzte Gestenmetadaten. Die echten Maus- und Tastaturinteraktionen und alle bisherigen Assertions bleiben erhalten.
