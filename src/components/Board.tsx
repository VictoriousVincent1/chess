import { useMemo, useState, type CSSProperties } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard, type Arrow } from 'react-chessboard';
import { CLASS_INFO, type Classification } from '../engine/evaluation';

type Props = {
  fen: string;
  orientation: 'white' | 'black';
  interactive: boolean; // may the user move pieces of `myColor`
  myColor: 'w' | 'b';
  lastMove?: { from: string; to: string };
  badge?: { square: string; classification: Classification };
  hintSquares?: string[];
  dangerSquares?: string[];
  arrows?: Arrow[];
  onMove: (from: string, to: string, promotion?: string) => boolean;
};

const PROMO = ['q', 'r', 'b', 'n'] as const;
const GLYPHS: Record<string, string> = { q: '♛', r: '♜', b: '♝', n: '♞' };

export function Board(p: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);

  const chess = useMemo(() => new Chess(p.fen), [p.fen]);
  const [prevFen, setPrevFen] = useState(p.fen);
  if (prevFen !== p.fen) {
    setPrevFen(p.fen);
    setSelected(null);
    setPromotion(null);
  }

  const targets = useMemo(() => {
    if (!selected) return [] as { to: string; capture: boolean }[];
    return chess.moves({ square: selected as Square, verbose: true }).map((m) => ({ to: m.to, capture: !!m.captured }));
  }, [selected, chess]);

  const checkSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    for (const row of chess.board()) for (const sq of row) if (sq && sq.type === 'k' && sq.color === chess.turn()) return sq.square;
    return null;
  }, [chess]);

  const canMove = (square: string) => {
    const pc = chess.get(square as Square);
    return p.interactive && !!pc && pc.color === p.myColor && chess.turn() === p.myColor;
  };

  const needsPromotion = (from: string, to: string) => {
    const pc = chess.get(from as Square);
    return pc?.type === 'p' && (to[1] === '8' || to[1] === '1') &&
      chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to);
  };

  const tryMove = (from: string, to: string) => {
    if (needsPromotion(from, to)) {
      setPromotion({ from, to });
      return false;
    }
    const ok = p.onMove(from, to);
    setSelected(null);
    return ok;
  };

  const onSquareClick = ({ square }: { square: string }) => {
    if (selected && targets.some((t) => t.to === square)) {
      tryMove(selected, square);
      return;
    }
    if (canMove(square)) setSelected(square === selected ? null : square);
    else setSelected(null);
  };

  const styleFor = (square: string): CSSProperties => {
    const layers: string[] = [];
    let bg: string | undefined;
    if (p.lastMove && (p.lastMove.from === square || p.lastMove.to === square)) bg = 'rgba(255, 255, 51, 0.42)';
    if (selected === square) bg = 'rgba(255, 255, 51, 0.6)';
    if (p.hintSquares?.includes(square)) bg = 'rgba(66, 165, 245, 0.6)';
    if (checkSquare === square) layers.push('radial-gradient(circle, rgba(255,0,0,0.85) 0%, rgba(231,0,0,0.5) 40%, transparent 75%)');
    const t = targets.find((x) => x.to === square);
    if (t) {
      layers.push(t.capture
        ? 'radial-gradient(circle, transparent 58%, rgba(0,0,0,0.18) 60%)'
        : 'radial-gradient(circle, rgba(0,0,0,0.18) 22%, transparent 24%)');
    }
    const style: CSSProperties = { width: '100%', height: '100%', position: 'relative' };
    if (layers.length) style.backgroundImage = layers.join(',');
    if (bg) style.backgroundColor = bg;
    if (p.dangerSquares?.includes(square)) style.boxShadow = 'inset 0 0 0 3px rgba(250, 65, 45, 0.85)';
    if (t || canMove(square)) style.cursor = 'pointer';
    return style;
  };

  return (
    <div className="board-wrap">
      <Chessboard
        options={{
          id: 'main-board',
          position: p.fen,
          boardOrientation: p.orientation,
          allowDragging: p.interactive,
          canDragPiece: ({ square }) => !!square && canMove(square),
          onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
          onPieceDrag: ({ square }) => square && setSelected(square),
          onSquareClick,
          arrows: p.arrows ?? [],
          darkSquareStyle: { backgroundColor: '#739552' },
          lightSquareStyle: { backgroundColor: '#ebecd0' },
          animationDurationInMs: 180,
          squareRenderer: ({ square, children }) => (
            <div style={styleFor(square)}>
              {children}
              {p.badge && p.badge.square === square && (
                <span className="square-badge" style={{ background: CLASS_INFO[p.badge.classification].color }}>
                  {CLASS_INFO[p.badge.classification].symbol}
                </span>
              )}
            </div>
          ),
        }}
      />
      {promotion && (
        <div className="promo-overlay" onClick={() => setPromotion(null)}>
          <div className="promo-box" onClick={(e) => e.stopPropagation()}>
            <div className="muted small">Promote to</div>
            <div className="promo-choices">
              {PROMO.map((pc) => (
                <button key={pc} className={`promo ${p.myColor === 'w' ? 'w' : 'b'}`}
                  onClick={() => { p.onMove(promotion.from, promotion.to, pc); setPromotion(null); setSelected(null); }}>
                  {GLYPHS[pc]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
