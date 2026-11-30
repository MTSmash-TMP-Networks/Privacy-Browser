# Privacy Browser 0.6.19

## Browser-Spiele mit Ton

- Web Audio bleibt standardmäßig gesperrt. Unter Extras → Spielton (WebAudio) erlauben … kann die aktuelle HTTP(S)-Origin im ausgewählten Tab nach ausdrücklicher Bestätigung freigegeben werden; das funktioniert auch für lokale Spielserver. Die globale Origin-Liste im Datenschutz-Dashboard ist weiterhin verfügbar.
- Der ausgewählte Tab wird mit der neuen, unveränderlichen Blink-/Preload-Konfiguration neu erstellt. Die Browser-Sitzung, die Cookies und die Position in der Tab-Leiste bleiben erhalten. Andere Tabs werden nicht neu geladen. Die Navigationshistorie und ungespeicherte Seitendaten dieses Tabs können verloren gehen. Die Freigabe gilt nur für die gewählte Origin in diesem Tab, nicht dauerhaft über Neustarts. Über Extras kann sie wieder widerrufen werden.
- Freigegebene Origin: AudioContext und OfflineAudioContext einschließlich WebKit-Namen werden nicht entfernt; die bestehende Chromium-Autoplay-Regel verlangt weiterhin Benutzeraktivierung. Andere Origins bleiben gesperrt. Kamera, Mikrofon, Bildschirmaufnahme, WebRTC und MediaRecorder werden nicht freigegeben. Die zusätzliche Audio-Oberfläche kann Fingerprinting ermöglichen; daher keine globale Freigabe.
- Neue Unit-Tests für Origin- und Navigationsbindung, erlaubte Audio-Graphen und gesperrte Aufnahme-APIs; nativer Browser-Test für erzeugte Audio-Samples, Originwechsel und Widerruf. Die tatsächlich hörbare Ausgabe auf dem Endgerät und das konkrete Spiel müssen praktisch überprüft werden. Gecko-Vorschau unverändert.
