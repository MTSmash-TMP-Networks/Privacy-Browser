# 0.6.0 - TMP Scraper: Bilder

- Aufgeloeste, tatsaechlich gewaehlte Bildquellen (`currentSrc`, `picture`, `srcset`) und verbreitete Lazy-Loading-Attribute werden erkannt. Platzhalter werden nach Moeglichkeit durch die eigentliche Bildadresse ersetzt.
- Relative Links werden mit der Basis-URL aufgeloest, CDN-Abfrageparameter unveraendert beibehalten und doppelte Bild-URLs entfernt.
- CSS-Hintergruende, Lazy-Loading-Hintergruende, SVG-Bildreferenzen, Videoposter und gaengige Artikelvorschauen werden als Bild-URLs erfasst. In der HTML-Kopie werden die aufgeloesten `img`-Quellen eingesetzt.
- Das Scraper-Menue zeigt nach erfolgreicher Uebertragung die Anzahl gesendeter Bild-URLs. Sie bestaetigt keine erfolgreiche Bildspeicherung beim Empfaenger.

Das bestehende API-Format bleibt unveraendert: `url`, `html_content`, `text_content`, `image_urls`, `video_urls`. Es werden Bildadressen uebertragen, keine Bilddateien. Erkennbare private/signierte Bild-URLs sowie Blob- und Data-URLs werden nicht weitergegeben. Bilder, die der Empfaenger ohne Anmeldesitzung, passende Header oder eigene Download-Funktion nicht abrufen kann, bleiben eingeschraenkt. Kein automatisches Scrollen, keine zusaetzlichen Bildabrufe und keine Aenderung der Website. Bildliste auf 1024 Adressen begrenzt; CSS-Erfassung auf 10000 Elemente begrenzt. Ein Live-Test am echten TMP-Empfaenger steht aus.

Tests: `python tools/test_scraper_images.py` verwendet synthetische Dokumente in lokalem Chromium mit blockierten Ressourcenanfragen (Playwright erforderlich). Die Browser-/Transport-Tests laufen mit `python tools/build.py --engine chromium --test`.
