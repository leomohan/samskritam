# संस्कृतम् · Sanskrit Unveiled — Interactive Learning App

An interactive web app built from the book **"Sanskrit Unveiled: A Rapid 4-Week Journey for English Learners"** by Mohan Krishnamurthy.

## Run it

No build step, no dependencies. Either:

- **Double-click `index.html`** (everything is self-contained, works offline), or
- Serve it: `python3 -m http.server 8741` in this folder, then open `http://127.0.0.1:8741`.

## What's inside

- **Dashboard** — progress at a glance, "continue where you left off", week-by-week map.
- **Course · 28 Days** — every day of the book with all three parts:
  - Part I · Simple Reading (vocabulary tables, reading practice)
  - Part II · Simple Conversation (dialogues)
  - Part III · Exercises — **960 auto-graded questions** (True/False, Fill-in-the-Blanks, Multiple Choice, and composition with model answers) using the book's own answer key.
- **Flashcards** — 200 vocabulary cards with flip animation and a simple box-based review system ("I know it" advances the card, "still learning" brings it back).
- **Script & Pronunciation** — the full Devanagari chapter: vowels, mātrās, and consonants by place of articulation. Tap any letter to hear it.
- **Aid Boxes A–H** — numbers 1–100, days/months, colors, household items, vegetables/fruits, professions, school supplies, travel/shopping — with instant search.
- **About the Method** — the book's introduction, explaining the learner-first approach.
- 🔊 **Text-to-speech** on every Devanagari word, phrase, and dialogue (uses your browser's Hindi/Sanskrit voice when available).
- **Progress is saved** in your browser (localStorage): quiz scores, completed days, flashcard boxes.

## Files

```
sanskrit-learning-app/
├── index.html        # app shell (favicon links, sidebar logo, footer)
├── css/styles.css    # theme (saffron/manuscript palette) and the desktop layout
├── css/views.css     # mobile and tablet layouts, scoped to html[data-view]
├── js/view.js        # picks the view: automatic by screen size, or the switch at top right
├── js/app.js         # SPA logic: router, lessons, quiz engine, flashcards, search
├── assets/           # logo, favicon, apple-touch icon
└── data/data.js      # the book, parsed into structured data (window.BOOK)
```

The book content was extracted from `Sanskrit Made Easy.docx` and parsed into
`data/data.js` (source parser kept at build time; regenerate with `python3 parse.py`, then `python3 repair_tables.py`, which puts misread table cells back in their columns).
