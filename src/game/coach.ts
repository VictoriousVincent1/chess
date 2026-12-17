// Plain-English coaching built on top of engine output and simple board heuristics.
import { Chess, type Move, type Square, type Color, type PieceSymbol } from 'chess.js';
import type { Score } from '../engine/stockfish';
import { formatScore, scoreToCp, type Classification } from '../engine/evaluation';

export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};
export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function uciToMove(fen: string, uci: string | null | undefined): Move | null {
  if (!uci) return null;
  try {
    const c = new Chess(fen);
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  } catch {
    return null;
  }
}

export function pvToSan(fen: string, pv: string[], max = 8): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    try {
      const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

/** Formats a PV with move numbers, e.g. "12. Nf3 Nc6 13. Bb5". */
export function formatPv(fen: string, pv: string[], max = 8): string {
  const sans = pvToSan(fen, pv, max);
  const parts = fen.split(' ');
  let moveNo = parseInt(parts[5], 10) || 1;
  let white = parts[1] === 'w';
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${moveNo}. ${san}`);
    else out.push(i === 0 ? `${moveNo}... ${san}` : san);
    if (!white) moveNo++;
    white = !white;
  });
  return out.join(' ');
}

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black');

function moverCp(s: Score, mover: Color) {
  return scoreToCp(s) * (mover === 'w' ? 1 : -1);
}

/** Explanation of the move just played. */
export function explainMove(p: {
  fenBefore: string;
  played: Move;
  classification: Classification;
  bestUci: string | null;
  bestPv: string[];
  before: Score;
  after: Score;
  replyPv: string[]; // engine's best continuation from the position after the move
}): { headline: string; detail: string } {
  const { played, classification } = p;
  const mover = played.color;
  const best = uciToMove(p.fenBefore, p.bestUci);
  const bestSan = best?.san;
  const reply = uciToMove(played.after, p.replyPv[0]);
  const afterCp = moverCp(p.after, mover);
  const beforeCp = moverCp(p.before, mover);

  const good = ['book', 'best', 'excellent', 'good', 'forced'].includes(classification);
  if (good) {
    let detail = '';
    if (classification === 'book') detail = 'A well-known opening move.';
    else if (classification === 'forced') detail = 'The only legal move.';
    else if (played.isCapture() && played.captured)
      detail = `You captured a ${PIECE_NAME[played.captured]}.`;
    else if (played.san.includes('#')) detail = 'Checkmate!';
    else if (played.isKingsideCastle() || played.isQueensideCastle())
      detail = 'Castling keeps your king safe and connects your rooks.';
    else if (played.san.includes('+')) detail = 'A useful check.';
    else if (classification === 'best') detail = 'That is exactly what the engine would play.';
    else if (bestSan) detail = `The engine slightly preferred ${bestSan}.`;
    return { headline: `${played.san} is ${articleFor(classification)}`, detail };
  }

  const reasons: string[] = [];
  if (p.after.mate !== undefined && ((mover === 'w' && p.after.mate < 0) || (mover === 'b' && p.after.mate > 0))) {
    reasons.push(`This allows checkmate in ${Math.abs(p.after.mate)}${reply ? `, starting with ${reply.san}` : ''}.`);
  } else if (p.before.mate !== undefined && ((mover === 'w' && p.before.mate > 0) || (mover === 'b' && p.before.mate < 0))) {
    reasons.push(`You had checkmate in ${Math.abs(p.before.mate)}${bestSan ? ` with ${bestSan}` : ''}.`);
  } else if (reply && reply.captured && PIECE_VALUE[reply.captured] >= 3) {
    const lost = reply.to === played.to ? `the ${PIECE_NAME[played.piece]} you just moved` : `your ${PIECE_NAME[reply.captured]} on ${reply.to}`;
    reasons.push(`It leaves ${lost} exposed — ${reply.san} wins it.`);
  } else if (best && best.captured && PIECE_VALUE[best.captured] >= 1 && !played.captured) {
    reasons.push(`You missed ${bestSan}, which wins a ${PIECE_NAME[best.captured]}.`);
  } else if (reply && reply.san.includes('+')) {
    reasons.push(`Your opponent gets a strong ${reply.san}.`);
  }
  if (bestSan && !reasons.some((r) => r.includes(bestSan))) reasons.push(`Better was ${bestSan}.`);

  if (Math.abs(beforeCp) < 9000 && Math.abs(afterCp) < 9000 && beforeCp > afterCp)
    reasons.push(`(Evaluation: ${formatScore(p.before)} → ${formatScore(p.after)})`);

  return { headline: `${played.san} is ${articleFor(classification)}`, detail: reasons.join(' ') };
}

function articleFor(c: Classification) {
  const map: Record<Classification, string> = {
    book: 'a book move', best: 'the best move', excellent: 'excellent', good: 'good',
    inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder', forced: 'forced',
  };
  return map[c];
}

export type Hint = {
  level: 1 | 2 | 3;
  text: string;
  squares: string[]; // squares to highlight
  arrow?: { from: string; to: string };
};

/** Progressive hints for the side to move, derived from the engine's best move. */
export function buildHint(fen: string, bestPv: string[], score: Score | undefined, level: 1 | 2 | 3): Hint | null {
  const best = uciToMove(fen, bestPv[0]);
  if (!best) return null;
  const mover = best.color;
  const theme: string[] = [];
  if (score?.mate !== undefined && ((mover === 'w' && score.mate > 0) || (mover === 'b' && score.mate < 0)))
    theme.push(`There is a forced checkmate in ${Math.abs(score.mate)}!`);
  if (best.san.includes('#')) theme.push('Look for checkmate.');
  else if (best.san.includes('+')) theme.push('Look for a check.');
  if (best.captured) theme.push('Something can be captured.');
  if (best.isKingsideCastle() || best.isQueensideCastle()) theme.push('Think about king safety.');
  if (best.promotion) theme.push('A pawn is ready to promote.');

  const piece = PIECE_NAME[best.piece];
  if (level === 1) {
    return {
      level,
      text: `${theme.join(' ')} Consider moving your ${piece}.`.trim(),
      squares: [best.from],
    };
  }
  if (level === 2) {
    return {
      level,
      text: `Move your ${piece} from ${best.from} to the highlighted square.`,
      squares: [best.from, best.to],
    };
  }
  const line = formatPv(fen, bestPv, 5);
  return {
    level,
    text: `Best move: ${best.san}. Engine line: ${line}`,
    squares: [best.from, best.to],
    arrow: { from: best.from, to: best.to },
  };
}

/** Pieces of `color` that are attacked and either undefended or attacked by a cheaper piece. */
export function hangingPieces(fen: string, color: Color): Square[] {
  const c = new Chess(fen);
  const opp: Color = color === 'w' ? 'b' : 'w';
  const out: Square[] = [];
  for (const row of c.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== color || sq.type === 'k') continue;
      const attackers = c.attackers(sq.square, opp);
      if (attackers.length === 0) continue;
      const defenders = c.attackers(sq.square, color);
      const cheapest = Math.min(...attackers.map((a) => PIECE_VALUE[c.get(a)!.type] || 100));
      if (defenders.length === 0 || cheapest < PIECE_VALUE[sq.type]) out.push(sq.square);
    }
  }
  return out;
}

/** FEN with the other side to move (for "what does my opponent threaten?"). Null if in check. */
export function nullMoveFen(fen: string): string | null {
  const c = new Chess(fen);
  if (c.inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const flipped = parts.join(' ');
  try {
    const t = new Chess(flipped);
    if (t.inCheck()) return null; // would be illegal
    return flipped;
  } catch {
    return null;
  }
}

export function describeThreat(fen: string, pv: string[]): string | null {
  const m = uciToMove(fen, pv[0]);
  if (!m) return null;
  if (m.san.includes('#')) return `${sideName(m.color)} threatens checkmate with ${m.san}!`;
  if (m.captured) return `${sideName(m.color)} threatens ${m.san}, taking your ${PIECE_NAME[m.captured]}.`;
  if (m.san.includes('+')) return `${sideName(m.color)} threatens the check ${m.san}.`;
  return `${sideName(m.color)}'s idea: ${m.san}.`;
}

export function materialCount(fen: string) {
  const c = new Chess(fen);
  const start: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  const have = { w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } };
  for (const row of c.board()) for (const sq of row) if (sq) have[sq.color][sq.type]++;
  // Pieces each side has captured (i.e. missing from the opponent).
  const captured = { w: [] as PieceSymbol[], b: [] as PieceSymbol[] };
  for (const t of ['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]) {
    for (let i = 0; i < Math.max(0, start[t] - have.b[t]); i++) captured.w.push(t);
    for (let i = 0; i < Math.max(0, start[t] - have.w[t]); i++) captured.b.push(t);
  }
  const value = (side: 'w' | 'b') =>
    (Object.keys(have[side]) as PieceSymbol[]).reduce((s, t) => s + have[side][t] * PIECE_VALUE[t], 0);
  return { captured, diff: value('w') - value('b') };
}
