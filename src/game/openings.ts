// A compact opening book: move sequences (SAN, space separated) -> opening name.
// Used to label the opening and mark early moves as "Book".

const BOOK: [string, string][] = [
  ['e4', "King's Pawn Opening"],
  ['e4 e5', 'Open Game'],
  ['e4 e5 Nf3', "King's Knight Opening"],
  ['e4 e5 Nf3 Nc6', "King's Knight Opening: Normal Variation"],
  ['e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez'],
  ['e4 e5 Nf3 Nc6 Bb5 a6', 'Ruy Lopez: Morphy Defense'],
  ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6', 'Ruy Lopez: Morphy Defense'],
  ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O', 'Ruy Lopez: Closed'],
  ['e4 e5 Nf3 Nc6 Bb5 Nf6', 'Ruy Lopez: Berlin Defense'],
  ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'Italian Game: Giuoco Piano'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'Italian Game: Giuoco Piano, Main Line'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'Italian Game: Evans Gambit'],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'Italian Game: Two Knights Defense'],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'Two Knights Defense: Fried Liver Attack setup'],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3', 'Italian Game: Two Knights, Modern'],
  ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'],
  ['e4 e5 Nf3 Nc6 d4 exd4 Nxd4', 'Scotch Game'],
  ['e4 e5 Nf3 Nc6 Nc3', 'Three Knights Opening'],
  ['e4 e5 Nf3 Nc6 Nc3 Nf6', 'Four Knights Game'],
  ['e4 e5 Nf3 Nf6', 'Petrov Defense'],
  ['e4 e5 Nf3 d6', 'Philidor Defense'],
  ['e4 e5 f4', "King's Gambit"],
  ['e4 e5 f4 exf4', "King's Gambit Accepted"],
  ['e4 e5 Nc3', 'Vienna Game'],
  ['e4 e5 Bc4', "Bishop's Opening"],
  ['e4 e5 Qh5', 'Wayward Queen Attack'],
  ['e4 c5', 'Sicilian Defense'],
  ['e4 c5 Nf3', 'Sicilian Defense'],
  ['e4 c5 Nf3 d6', 'Sicilian Defense: Modern'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3', 'Sicilian Defense: Open'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Sicilian Defense: Najdorf Variation'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Sicilian Defense: Dragon Variation'],
  ['e4 c5 Nf3 Nc6', 'Sicilian Defense: Old Sicilian'],
  ['e4 c5 Nf3 e6', 'Sicilian Defense: French Variation'],
  ['e4 c5 Nc3', 'Sicilian Defense: Closed'],
  ['e4 c5 c3', 'Sicilian Defense: Alapin Variation'],
  ['e4 e6', 'French Defense'],
  ['e4 e6 d4 d5', 'French Defense'],
  ['e4 e6 d4 d5 e5', 'French Defense: Advance Variation'],
  ['e4 e6 d4 d5 Nc3', 'French Defense: Paris Variation'],
  ['e4 e6 d4 d5 exd5 exd5', 'French Defense: Exchange Variation'],
  ['e4 c6', 'Caro-Kann Defense'],
  ['e4 c6 d4 d5', 'Caro-Kann Defense'],
  ['e4 c6 d4 d5 e5', 'Caro-Kann Defense: Advance Variation'],
  ['e4 c6 d4 d5 Nc3 dxe4 Nxe4', 'Caro-Kann Defense: Main Line'],
  ['e4 d5', 'Scandinavian Defense'],
  ['e4 d5 exd5 Qxd5', 'Scandinavian Defense: Main Line'],
  ['e4 d5 exd5 Qxd5 Nc3 Qa5', 'Scandinavian Defense: Main Line'],
  ['e4 d6', 'Pirc Defense'],
  ['e4 g6', 'Modern Defense'],
  ['e4 Nf6', "Alekhine's Defense"],
  ['d4', "Queen's Pawn Opening"],
  ['d4 d5', 'Closed Game'],
  ['d4 d5 c4', "Queen's Gambit"],
  ['d4 d5 c4 e6', "Queen's Gambit Declined"],
  ['d4 d5 c4 e6 Nc3 Nf6', "Queen's Gambit Declined"],
  ['d4 d5 c4 dxc4', "Queen's Gambit Accepted"],
  ['d4 d5 c4 c6', 'Slav Defense'],
  ['d4 d5 Bf4', 'London System'],
  ['d4 d5 Nf3 Nf6 Bf4', 'London System'],
  ['d4 Nf6', 'Indian Defense'],
  ['d4 Nf6 Bf4', 'London System'],
  ['d4 Nf6 c4', 'Indian Defense'],
  ['d4 Nf6 c4 g6', "King's Indian Defense"],
  ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6', "King's Indian Defense: Normal Variation"],
  ['d4 Nf6 c4 g6 Nc3 d5', 'Grünfeld Defense'],
  ['d4 Nf6 c4 e6', 'Indian Defense: East Indian'],
  ['d4 Nf6 c4 e6 Nc3 Bb4', 'Nimzo-Indian Defense'],
  ['d4 Nf6 c4 e6 Nf3 b6', "Queen's Indian Defense"],
  ['d4 Nf6 c4 c5', 'Benoni Defense'],
  ['d4 f5', 'Dutch Defense'],
  ['c4', 'English Opening'],
  ['c4 e5', 'English Opening: Reversed Sicilian'],
  ['c4 c5', 'English Opening: Symmetrical'],
  ['c4 Nf6', 'English Opening: Anglo-Indian'],
  ['Nf3', 'Réti Opening'],
  ['Nf3 d5 c4', 'Réti Opening'],
  ['g3', "King's Fianchetto Opening"],
  ['b3', 'Nimzo-Larsen Attack'],
  ['f4', "Bird's Opening"],
];

const MAP = new Map(BOOK);

export function lookupOpening(sans: string[]): { name: string; plies: number } | null {
  for (let n = Math.min(sans.length, 14); n > 0; n--) {
    const name = MAP.get(sans.slice(0, n).join(' '));
    if (name) return { name, plies: n };
  }
  return null;
}

/** True if the sequence up to this ply is exactly in the book. */
export function isBookPosition(sans: string[]): boolean {
  return MAP.has(sans.join(' '));
}
