# Disappear Connect 4

A small browser game: 4x4 Connect Four with disappearing oldest pieces after the 6th piece. Built with plain HTML, CSS and JavaScript.

How to run

Open `index.html` in a modern browser (Chrome, Firefox, Edge, Safari).

Features

- 4x5 grid (4 rows, 5 columns)
- Blue vs Red
- Pieces drop to lowest available slot in a column
- Each player keeps at most 5 pieces on board; the oldest disappears when placing the 6th
- Win when exactly 4 in a row (horizontal, vertical, diagonal)
- Simple sounds using WebAudio
- Restart button

Files

- `index.html` — main page
- `styles.css` — minimal styling and animations
- `script.js` — game logic

Notes

Sounds are synthesized with WebAudio for portability and small project size.

License: MIT-like for personal and educational use.
