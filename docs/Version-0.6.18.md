# Privacy Browser 0.6.18

## Maussteuerung in Browser-Spielen

Die vorherige allgemeine Ablehnung von Website-Berechtigungen blockierte Chromium `pointerLock`, das 3D-Spiele für relative Mausbewegungen und Kamerasteuerung nutzen.

- Nach einer nativen Maus- oder geeigneten Tastatureingabe darf ein aktives, fokussiertes HTTP(S)-Hauptdokument innerhalb von fünf Sekunden die native Pointer-Lock-Berechtigung erhalten. Auch Spiele auf lokalen HTTP-Servern werden berücksichtigt.
- Die Maus kann vom Spiel über `requestPointerLock()` übernommen und mit Escape wieder freigegeben werden. Tab-/Fokuswechsel und Navigation widerrufen die Freigabe und lösen gegebenenfalls die Zeigersperre über die native DOM-API. Die Chromium-eigenen Sicherheitsprüfungen und User-Activation-Regeln bleiben aktiv.
- Keine dauerhafte oder globale Berechtigung. Fremde Unterframes, inaktive Tabs, interne Browser- und Transportsitzungen, Keyboard Lock, Kamera, Mikrofon und die übrigen Berechtigungen bleiben unverändert gesperrt. Keine Änderung der Sandbox oder der Netzwerkregeln. Unadjusted Movement hängt weiterhin von Chromium und dem Betriebssystem ab.
- Unit-Tests für Ursprung, Fokus, Ablauf, Widerruf und verbotene Berechtigungen sowie ein nativer Canvas-Desktop-Test für Sperre und Escape wurden ergänzt. Die praktische Prüfung im betroffenen Spiel und die Plattform-CI stehen aus.

Referenzen: Electron Session API (`pointerLock`), MDN Pointer Lock API.
