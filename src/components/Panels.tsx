import type { Move, PieceSymbol } from 'chess.js';
import type { AnalysisResult, Score } from '../engine/stockfish';
import { CLASS_INFO, formatScore, winPercent, type Classification } from '../engine/evaluation';
import { formatPv } from '../game/coach';

const GLYPH: Record<PieceSymbol, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };

export function EvalBar({ score, flipped }: { score: Score | undefined; flipped: boolean }) {
  const white = score ? winPercent(score) : 50;
  const label = formatScore(score).replace('+', '');
  const whiteAhead = white >= 50;
  return (
    <div className={`eval-bar ${flipped ? 'flipped' : ''}`} title={`Evaluation: ${formatScore(score)}`}>
      <div className="eval-white" style={{ height: `${white}%` }} />
      <span className={`eval-label ${whiteAhead ? 'bottom' : 'top'}`}>{label}</span>
    </div>
  );
}

export function PlayerBar(p: {
  name: string;
  rating?: number;
  avatar: string;
  avatarBg: string;
  captured: PieceSymbol[];
  diff: number;
  pieceColor: 'w' | 'b';
  clockMs: number | null;
  active: boolean;
  status?: string;
}) {
  return (
    <div className="player-bar">
      <div className="avatar" style={{ background: p.avatarBg }}>{p.avatar}</div>
      <div className="player-info">
        <div className="player-name">
          {p.name} {p.rating !== undefined && <span className="rating">({p.rating})</span>}
          {p.status && <span className="status">{p.status}</span>}
        </div>
        <div className={`captured ${p.pieceColor === 'w' ? 'of-black' : 'of-white'}`}>
          {p.captured.map((t, i) => (
            <span key={i}>{GLYPH[t]}</span>
          ))}
          {p.diff > 0 && <span className="diff">+{p.diff}</span>}
        </div>
      </div>
      {p.clockMs !== null && <Clock ms={p.clockMs} active={p.active} />}
    </div>
  );
}

function Clock({ ms, active }: { ms: number; active: boolean }) {
  const t = Math.max(0, ms);
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const tenths = Math.floor((t % 1000) / 100);
  const text = t < 20000 ? `${m}:${String(s).padStart(2, '0')}.${tenths}` : `${m}:${String(s).padStart(2, '0')}`;
  return <div className={`clock ${active ? 'active' : ''} ${t < 20000 ? 'low' : ''}`}>{text}</div>;
}

export type MoveInfo = { classification?: Classification };

export function MoveList(p: {
  moves: Move[];
  info: (MoveInfo | undefined)[];
  currentPly: number;
  onSelect: (ply: number) => void;
  showClassFor: (color: 'w' | 'b') => boolean;
  startMoveNumber: number;
}) {
  const rows: { no: number; w?: number; b?: number }[] = [];
  p.moves.forEach((m, i) => {
    if (m.color === 'w' || rows.length === 0) {
      rows.push({ no: p.startMoveNumber + rows.length, [m.color]: i });
    } else {
      rows[rows.length - 1].b = i;
    }
  });
  const cell = (i: number | undefined) => {
    if (i === undefined) return <span className="move-cell empty" />;
    const m = p.moves[i];
    const c = p.info[i]?.classification;
    const show = c && p.showClassFor(m.color) && c !== 'book' && c !== 'forced';
    return (
      <button className={`move-cell ${p.currentPly === i + 1 ? 'current' : ''}`} onClick={() => p.onSelect(i + 1)}>
        {m.san}
        {show && (
          <span className="cls" style={{ color: CLASS_INFO[c].color }}>
            {CLASS_INFO[c].symbol}
          </span>
        )}
      </button>
    );
  };
  return (
    <div className="move-list">
      {rows.length === 0 && <div className="muted small">Moves will appear here.</div>}
      {rows.map((r) => (
        <div className="move-row" key={r.no}>
          <span className="move-no">{r.no}.</span>
          {cell(r.w)}
          {cell(r.b)}
        </div>
      ))}
    </div>
  );
}

export function EngineLines({ analysis, fen }: { analysis: AnalysisResult | undefined; fen: string }) {
  if (!analysis || analysis.lines.length === 0) return <div className="muted small">Analyzing…</div>;
  return (
    <div className="engine-lines">
      <div className="muted small">Stockfish 19 · depth {analysis.depth}</div>
      {analysis.lines.map((l) => (
        <div className="engine-line" key={l.multipv}>
          <span className={`score-chip ${winPercent(l.score) >= 50 ? 'w' : 'b'}`}>{formatScore(l.score)}</span>
          <span className="pv">{formatPv(fen, l.pv, 10)}</span>
        </div>
      ))}
    </div>
  );
}

export function ClassBadge({ c, size = 22 }: { c: Classification; size?: number }) {
  const info = CLASS_INFO[c];
  return (
    <span className="class-badge" style={{ background: info.color, width: size, height: size, fontSize: size * 0.5 }}>
      {info.symbol}
    </span>
  );
}

export function EvalGraph(p: { scores: (Score | undefined)[]; classes: (Classification | undefined)[]; current: number; onSelect: (ply: number) => void }) {
  const W = 300;
  const H = 70;
  const n = Math.max(1, p.scores.length - 1);
  const pts = p.scores.map((s, i) => [(i / n) * W, H - ((s ? winPercent(s) : 50) / 100) * H] as const);
  const area = `M0,${H} ` + pts.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${W},${H} Z`;
  return (
    <svg className="eval-graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
      onClick={(e) => {
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        const ply = Math.round(((e.clientX - r.left) / r.width) * n);
        p.onSelect(Math.max(0, Math.min(n, ply)));
      }}>
      <rect x="0" y="0" width={W} height={H} fill="#403d39" />
      <path d={area} fill="#f0f0f0" />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#888" strokeWidth="0.5" />
      <line x1={(p.current / n) * W} x2={(p.current / n) * W} y1="0" y2={H} stroke="#81b64c" strokeWidth="1.5" />
      {p.classes.map((c, i) => {
        if (!c || !['inaccuracy', 'mistake', 'blunder'].includes(c)) return null;
        const [x, y] = pts[i + 1] ?? [0, 0];
        return <circle key={i} cx={x} cy={y} r="2.6" fill={CLASS_INFO[c].color} stroke="#222" strokeWidth="0.4" />;
      })}
    </svg>
  );
}
