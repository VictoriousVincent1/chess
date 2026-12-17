# Chess Coach

A chess training site for new players: play against bots of graded strength while a coach analyzes every move in real time.

## Run

```bash
npm install     # also copies the Stockfish WASM engine into public/engine
npm run dev     # http://localhost:5173
npm run build   # production build in dist/
```

## Features

- **Play vs Bot**: 7 bots from 250 to 2500 rating. Choose your color and time control (no clock, or 3|2 up to 30|0).
- **Board**: drag-and-drop or click-to-move, legal-move dots, last-move and check highlights, promotion picker, flip board, sounds.
- **Live analysis**: Stockfish 19 (lite, runs in the browser as a Web Worker) analyzes every position as the game goes. Shows an eval bar and, if you turn them on, the top 3 engine lines.
- **Move feedback**: each move is labelled Book / Best / Excellent / Good / Inaccuracy / Mistake / Blunder (based on how much winning chance it gives up), with a plain-English reason ("leaves your bishop exposed — Nxa6 wins it"), a *Show best move* button and *Try again*.
- **Hints**: three levels: which piece to move, then where it goes, then the full best line with an arrow.
- **Threats**: shows what your opponent would play if it were their move.
- **Undefended pieces**: your attacked, poorly defended pieces get a red outline.
- **Game review**: accuracy for both sides, move-quality counts, and an eval graph you can click to jump to a move.
- Opening names, captured pieces with material count, takeback, draw offer, resign, copy PGN, keyboard navigation (← → ↑ ↓), and win/loss records per bot saved in the browser.

## Code layout

| Path | Purpose |
| --- | --- |
| `src/engine/stockfish.ts` | UCI wrapper around the Stockfish worker: a job queue, MultiPV, scores from White's point of view |
| `src/engine/evaluation.ts` | Win %, move classification, accuracy |
| `src/game/bots.ts` | Bot personalities and how each one picks a move |
| `src/game/coach.ts` | Explanations, hints, threats, undefended pieces, material |
| `src/game/openings.ts` | Small opening book |
| `src/components/` | Board, panels, dialogs |
| `src/App.tsx` | Game state and flow |

## Roadmap

- Multiplayer (needs a backend, for example WebSocket rooms; the game logic in `src/game` doesn't depend on the UI)
- Puzzles built from the player's own mistakes
- Accounts and ratings

Stockfish is GPL-3.0; keep that in mind before distributing the site.

## Deploy

Live at https://chess-coach-vw.netlify.app (Netlify). To publish changes:

```bash
npm run deploy
```
