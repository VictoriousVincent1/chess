import type { Score } from './stockfish';

export type Classification =
  | 'book'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'forced';

export const CLASS_INFO: Record<Classification, { label: string; color: string; symbol: string }> = {
  book: { label: 'Book', color: '#a88865', symbol: '📖' },
  best: { label: 'Best', color: '#81b64c', symbol: '★' },
  excellent: { label: 'Excellent', color: '#96bc4b', symbol: '👍' },
  good: { label: 'Good', color: '#95af8a', symbol: '✓' },
  inaccuracy: { label: 'Inaccuracy', color: '#f7c631', symbol: '?!' },
  mistake: { label: 'Mistake', color: '#ffa459', symbol: '?' },
  blunder: { label: 'Blunder', color: '#fa412d', symbol: '??' },
  forced: { label: 'Forced', color: '#97a1a8', symbol: '→' },
};

/** Centipawns from White's POV; mates are mapped to large values. */
export function scoreToCp(s: Score): number {
  if (s.mate !== undefined) {
    if (s.mate === 0) return 0;
    return s.mate > 0 ? 10000 - s.mate * 10 : -10000 - s.mate * 10;
  }
  return s.cp ?? 0;
}

/** Winning chances for White, 0..100 (Lichess model). */
export function winPercent(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 100 : s.mate < 0 ? 0 : 50;
  const cp = Math.max(-1000, Math.min(1000, s.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function formatScore(s: Score | undefined): string {
  if (!s) return '0.0';
  if (s.cp !== undefined && Math.abs(s.cp) >= 100000) return '#';
  if (s.mate !== undefined) return s.mate === 0 ? '#' : `${s.mate > 0 ? '' : '-'}M${Math.abs(s.mate)}`;
  const v = (s.cp ?? 0) / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}

/** Per-move accuracy from the mover's win% drop (Lichess formula). */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const drop = Math.max(0, winBefore - winAfter);
  const acc = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

export function classifyMove(params: {
  before: Score; // best eval of the position before the move (White POV)
  after: Score; // eval after the move (White POV)
  mover: 'w' | 'b';
  playedUci: string;
  bestUci: string | null;
  isBook: boolean;
  legalMoveCount: number;
}): { classification: Classification; winDrop: number; accuracy: number } {
  const sign = params.mover === 'w' ? 1 : -1;
  const wb = params.mover === 'w' ? winPercent(params.before) : 100 - winPercent(params.before);
  const wa = params.mover === 'w' ? winPercent(params.after) : 100 - winPercent(params.after);
  const winDrop = Math.max(0, wb - wa);
  const accuracy = moveAccuracy(wb, wa);

  let classification: Classification;
  if (params.legalMoveCount === 1) classification = 'forced';
  else if (params.isBook) classification = 'book';
  else if (params.bestUci && params.playedUci === params.bestUci) classification = 'best';
  else if (winDrop < 2) classification = 'excellent';
  else if (winDrop < 5) classification = 'good';
  else if (winDrop < 10) classification = 'inaccuracy';
  else if (winDrop < 20) classification = 'mistake';
  else classification = 'blunder';

  // Missing a forced mate while still clearly winning is at most a mistake.
  const beforeCp = scoreToCp(params.before) * sign;
  const afterCp = scoreToCp(params.after) * sign;
  if (classification === 'blunder' && beforeCp > 9000 && afterCp > 400) classification = 'mistake';

  return { classification, winDrop, accuracy };
}
