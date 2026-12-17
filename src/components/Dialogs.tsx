import { useState } from 'react';
import { BOTS, type Bot } from '../game/bots';

export type TimeControl = { label: string; base: number; inc: number } | null; // seconds
export const TIME_CONTROLS: TimeControl[] = [
  null,
  { label: '3 | 2', base: 180, inc: 2 },
  { label: '5 | 0', base: 300, inc: 0 },
  { label: '10 | 0', base: 600, inc: 0 },
  { label: '15 | 10', base: 900, inc: 10 },
  { label: '30 | 0', base: 1800, inc: 0 },
];

export type Setup = {
  bot: Bot;
  color: 'w' | 'b' | 'random';
  time: TimeControl;
};

export type Stats = Record<string, { w: number; l: number; d: number }>;

export function NewGameDialog(p: { initial: Setup; stats: Stats; onStart: (s: Setup) => void; onClose?: () => void }) {
  const [bot, setBot] = useState(p.initial.bot);
  const [color, setColor] = useState(p.initial.color);
  const [time, setTime] = useState<TimeControl>(p.initial.time);
  return (
    <div className="modal-backdrop">
      <div className="modal wide">
        <div className="modal-head">
          <h2>Play vs Bot</h2>
          {p.onClose && <button className="icon-btn" onClick={p.onClose} aria-label="Close">✕</button>}
        </div>
        <div className="bot-grid">
          {BOTS.map((b) => {
            const s = p.stats[b.id];
            return (
              <button key={b.id} className={`bot-card ${b.id === bot.id ? 'selected' : ''}`} onClick={() => setBot(b)}>
                <div className="avatar big" style={{ background: b.color }}>{b.avatar}</div>
                <div className="bot-name">{b.name}</div>
                <div className="rating">{b.rating}</div>
                {s && <div className="muted tiny">{s.w}W · {s.l}L · {s.d}D</div>}
              </button>
            );
          })}
        </div>
        <div className="bot-blurb">
          <strong>{bot.name} ({bot.rating}):</strong> {bot.blurb}
        </div>

        <div className="setup-row">
          <span className="setup-label">I play</span>
          <div className="seg">
            {(['w', 'random', 'b'] as const).map((c) => (
              <button key={c} className={color === c ? 'on' : ''} onClick={() => setColor(c)}>
                {c === 'w' ? '♔ White' : c === 'b' ? '♚ Black' : '🎲 Random'}
              </button>
            ))}
          </div>
        </div>
        <div className="setup-row">
          <span className="setup-label">Time</span>
          <div className="seg">
            {TIME_CONTROLS.map((t) => (
              <button key={t?.label ?? 'none'} className={time?.label === t?.label ? 'on' : ''} onClick={() => setTime(t)}>
                {t ? t.label : '∞ None'}
              </button>
            ))}
          </div>
        </div>
        <button className="btn primary big" onClick={() => p.onStart({ bot, color, time })}>Play</button>
      </div>
    </div>
  );
}

export function GameOverDialog(p: {
  title: string;
  reason: string;
  accuracy?: { me: number | null; bot: number | null };
  onReview: () => void;
  onRematch: () => void;
  onNew: () => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop" onClick={p.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{p.title}</h2>
          <button className="icon-btn" onClick={p.onClose} aria-label="Close">✕</button>
        </div>
        <p className="muted">{p.reason}</p>
        {p.accuracy && (
          <div className="acc-row">
            <div><div className="acc">{p.accuracy.me?.toFixed(1) ?? '–'}</div><div className="muted tiny">Your accuracy</div></div>
            <div><div className="acc">{p.accuracy.bot?.toFixed(1) ?? '–'}</div><div className="muted tiny">Bot accuracy</div></div>
          </div>
        )}
        <button className="btn primary big" onClick={p.onReview}>⭐ Game Review</button>
        <div className="btn-row">
          <button className="btn" onClick={p.onRematch}>Rematch</button>
          <button className="btn" onClick={p.onNew}>New Bot</button>
        </div>
      </div>
    </div>
  );
}
