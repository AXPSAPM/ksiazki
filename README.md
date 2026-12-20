# Książki

Prosta aplikacja (PWA) do zapisywania czytanych i przeczytanych książek. Po polsku, bez logowania, dane tylko w telefonie (IndexedDB). Działa offline.

- **Czytam**: start, pauza, stop, zapis strony i czasu, gratulacje, ocena 1–5, TOP i notka po skończeniu.
- **Dodaj**: wyszukiwanie (Google Books, Open Library), skan ISBN aparatem, ręcznie ze zdjęciem okładki, książki przeczytane wcześniej.
- **Seria**: dni z rzędu, kalendarz, poprawianie i usuwanie sesji, flaga przy podejrzanie długiej sesji.
- **Przeczytane**: półka z filtrem rok / wszystkie / TOP.
- **Kopia**: zapis i wczytanie kopii JSON (np. do iCloud Drive).

Instalacja na iPhonie: otwórz stronę w Safari, Udostępnij → „Do ekranu początkowego”.

Skaner ISBN: [html5-qrcode](https://github.com/mebjas/html5-qrcode) (Apache 2.0), w `vendor/`.
