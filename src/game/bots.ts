import { Chess } from 'chess.js';
import type { StockfishEngine } from '../engine/stockfish';
import { scoreToCp } from '../engine/evaluation';

export type Bot = {
  id: string;
  name: string;
  rating: number;
  avatar: string;
  color: string;
  blurb: string;
  // engine settings
  skill: number; // Stockfish Skill Level 0..20
  depth: number;
  multipv: number;
  randomMoveChance: number; // chance to play any legal move
  temperature: number; // centipawns; higher = more willing to pick weaker candidate moves
  thinkMs: [number, number];
};

export const BOTS: Bot[] = [
  {
    id: 'pip', name: 'Pip', rating: 250, avatar: '🐣', color: '#f6c453',
    blurb: 'Just learned how the pieces move. Leaves pieces hanging a lot.',
    skill: 0, depth: 1, multipv: 6, randomMoveChance: 0.35, temperature: 400, thinkMs: [400, 900],
  },
  {
    id: 'rosa', name: 'Rosa', rating: 500, avatar: '🌹', color: '#e66b7a',
    blurb: 'Knows to grab free pieces, but often misses your threats.',
    skill: 0, depth: 2, multipv: 5, randomMoveChance: 0.18, temperature: 220, thinkMs: [500, 1200],
  },
  {
    id: 'theo', name: 'Theo', rating: 800, avatar: '🦊', color: '#f08a3c',
    blurb: 'Likes quick attacks. Will punish obvious blunders.',
    skill: 2, depth: 4, multipv: 4, randomMoveChance: 0.08, temperature: 120, thinkMs: [600, 1400],
  },
  {
    id: 'mira', name: 'Mira', rating: 1100, avatar: '🦉', color: '#8b7bd8',
    blurb: 'Solid club beginner. Develops pieces and castles early.',
    skill: 5, depth: 6, multipv: 4, randomMoveChance: 0.04, temperature: 70, thinkMs: [700, 1600],
  },
  {
    id: 'bruno', name: 'Bruno', rating: 1400, avatar: '🐻', color: '#9a6b47',
    blurb: 'Tactically alert. Spots forks and pins.',
    skill: 8, depth: 8, multipv: 3, randomMoveChance: 0.015, temperature: 40, thinkMs: [800, 1800],
  },
  {
    id: 'sable', name: 'Sable', rating: 1800, avatar: '🐺', color: '#5b7c99',
    blurb: 'Strong tournament player. Converts small advantages.',
    skill: 13, depth: 11, multipv: 2, randomMoveChance: 0, temperature: 15, thinkMs: [900, 2000],
  },
  {
    id: 'titan', name: 'Titan', rating: 2500, avatar: '🤖', color: '#3b3f46',
    blurb: 'Full-strength engine. Good luck.',
    skill: 20, depth: 16, multipv: 1, randomMoveChance: 0, temperature: 0, thinkMs: [600, 1200],
  },
];

/** Picks the bot's move: engine candidates sampled by strength, with occasional random moves. */
export async function chooseBotMove(engine: StockfishEngine, fen: string, bot: Bot): Promise<string | null> {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;

  if (Math.random() < bot.randomMoveChance) {
    const m = legal[Math.floor(Math.random() * legal.length)];
    return m.from + m.to + (m.promotion ?? '');
  }

  const result = await engine.analyze(fen, { depth: bot.depth, multipv: bot.multipv, skill: bot.skill });
  if (!result) return null;
  if (bot.temperature <= 0 || result.lines.length <= 1) return result.bestMove;

  const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
  const scored = result.lines.map((l) => ({ move: l.pv[0], cp: scoreToCp(l.score) * sign }));
  const top = Math.max(...scored.map((s) => s.cp));
  const weights = scored.map((s) => Math.exp((s.cp - top) / bot.temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < scored.length; i++) {
    r -= weights[i];
    if (r <= 0) return scored[i].move;
  }
  return scored[0].move;
}
