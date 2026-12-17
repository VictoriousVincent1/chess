import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import type { Arrow } from 'react-chessboard';
import { StockfishEngine, type AnalysisResult } from './engine/stockfish';
import { CLASS_INFO, classifyMove, scoreToCp, type Classification } from './engine/evaluation';
import { BOTS, chooseBotMove } from './game/bots';
import { isBookPosition, lookupOpening } from './game/openings';
import { buildHint, describeThreat, explainMove, hangingPieces, materialCount, nullMoveFen } from './game/coach';
import { playSound, setSoundEnabled } from './game/sound';
import { Board } from './components/Board';
import { ClassBadge, EngineLines, EvalBar, EvalGraph, MoveList, PlayerBar } from './components/Panels';
import { GameOverDialog, NewGameDialog, type Setup, type Stats } from './components/Dialogs';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ANALYSIS_DEPTH = 14;

type Result = { winner: 'w' | 'b' | null; reason: string };
type Stage = 'setup' | 'playing' | 'over' | 'review';
type Settings = {
  showEval: boolean;
  showFeedback: boolean;
  showBestArrow: boolean;
  showHanging: boolean;
  showLines: boolean;
  sound: boolean;
  allowTakebacks: boolean;
};

const DEFAULT_SETTINGS: Settings = {
  showEval: true, showFeedback: true, showBestArrow: false, showHanging: true,
  showLines: false, sound: true, allowTakebacks: true,
};

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
}

function terminalAnalysis(fen: string): AnalysisResult | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) {
    const cp = c.turn() === 'w' ? -100000 : 100000;
    return { fen, depth: 99, bestMove: null, lines: [{ multipv: 1, depth: 99, score: { cp }, pv: [] }] };
  }
  if (c.isDraw()) return { fen, depth: 99, bestMove: null, lines: [{ multipv: 1, depth: 99, score: { cp: 0 }, pv: [] }] };
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const other = (c: 'w' | 'b') => (c === 'w' ? 'b' : 'w');

export default function App() {
  const [setup, setSetup] = useState<Setup>(() => {
    const saved = load<{ botId?: string; color?: Setup['color']; time?: Setup['time'] }>('cc.setup', {});
    return { bot: BOTS.find((b) => b.id === saved.botId) ?? BOTS[2], color: saved.color ?? 'w', time: saved.time ?? null };
  });
  const [settings, setSettings] = useState<Settings>(() => load('cc.settings', DEFAULT_SETTINGS));
  const [stats, setStats] = useState<Stats>(() => load('cc.stats', {}));

  const [stage, setStage] = useState<Stage>('setup');
  const [showNewGame, setShowNewGame] = useState(true);
  const [showGameOver, setShowGameOver] = useState(false);
  const [myColor, setMyColor] = useState<'w' | 'b'>('w');
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [moves, setMoves] = useState<Move[]>([]);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [clocks, setClocks] = useState<{ w: number; b: number } | null>(null);
  const [analyses, setAnalyses] = useState<Record<string, AnalysisResult>>({});
  const [partials, setPartials] = useState<Record<string, AnalysisResult>>({});
  const [hint, setHint] = useState<{ ply: number; level: 1 | 2 | 3 } | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [showThreat, setShowThreat] = useState(false);
  const [showBestPly, setShowBestPly] = useState<number | null>(null);
  const [botThinking, setBotThinking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const analysisEngine = useRef<StockfishEngine | null>(null);
  const botEngine = useRef<StockfishEngine | null>(null);
  const pending = useRef(new Set<string>());
  const generation = useRef(0);
  const botToken = useRef(0);
  const movesRef = useRef(moves);
  movesRef.current = moves;

  useEffect(() => {
    analysisEngine.current = new StockfishEngine();
    botEngine.current = new StockfishEngine();
    return () => {
      analysisEngine.current?.terminate();
      botEngine.current?.terminate();
    };
  }, []);

  useEffect(() => localStorage.setItem('cc.settings', JSON.stringify(settings)), [settings]);
  useEffect(() => localStorage.setItem('cc.stats', JSON.stringify(stats)), [stats]);
  useEffect(() => setSoundEnabled(settings.sound), [settings.sound]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  // ---------- derived positions ----------
  const fens = useMemo(() => [START, ...moves.map((m) => m.after)], [moves]);
  const livePly = moves.length;
  const ply = viewPly ?? livePly;
  const fen = fens[ply];
  const liveFen = fens[livePly];
  const liveTurn = liveFen.split(' ')[1] as 'w' | 'b';
  const isLive = ply === livePly;
  const playing = stage === 'playing' && !result;
  const myTurn = playing && liveTurn === myColor;

  const threatFen = useMemo(() => {
    if (!showThreat || stage === 'setup') return null;
    const turn = fen.split(' ')[1];
    if (turn !== myColor) return null;
    return nullMoveFen(fen);
  }, [showThreat, fen, myColor, stage]);

  // ---------- engine analysis of every position ----------
  useEffect(() => {
    const eng = analysisEngine.current;
    if (!eng || stage === 'setup') return;
    const wanted = threatFen ? [...fens, threatFen] : fens;
    const gen = generation.current;
    for (const f of wanted) {
      if (analyses[f] || pending.current.has(f)) continue;
      const term = terminalAnalysis(f);
      if (term) {
        setAnalyses((a) => ({ ...a, [f]: term }));
        continue;
      }
      pending.current.add(f);
      eng.analyze(f, {
        depth: ANALYSIS_DEPTH,
        multipv: 3,
        onUpdate: (r) => gen === generation.current && setPartials((p) => ({ ...p, [f]: r })),
      }).then((r) => {
        if (gen !== generation.current) return;
        pending.current.delete(f);
        if (r) setAnalyses((a) => ({ ...a, [f]: r }));
      });
    }
  }, [fens, analyses, threatFen, stage]);

  const analysisFor = useCallback((f: string) => analyses[f] ?? partials[f], [analyses, partials]);
  const current = analysisFor(fen);

  // ---------- move classification ----------
  const moveInfo = useMemo(() => {
    return moves.map((m, i) => {
      const a0 = analyses[fens[i]];
      const a1 = analyses[fens[i + 1]];
      if (!a0?.lines[0] || !a1?.lines[0]) return undefined;
      const sans = moves.slice(0, i + 1).map((x) => x.san);
      const legal = new Chess(fens[i]).moves().length;
      const res = classifyMove({
        before: a0.lines[0].score,
        after: a1.lines[0].score,
        mover: m.color,
        playedUci: m.lan,
        bestUci: a0.bestMove,
        isBook: i < 20 && isBookPosition(sans),
        legalMoveCount: legal,
      });
      return { ...res, bestUci: a0.bestMove, bestPv: a0.lines[0].pv, before: a0.lines[0].score, after: a1.lines[0].score, replyPv: a1.lines[0].pv };
    });
  }, [moves, analyses, fens]);

  // ---------- game flow ----------
  const finishGame = useCallback((r: Result) => {
    setResult(r);
    setStage('over');
    setShowGameOver(true);
    setBotThinking(false);
    botToken.current++;
    botEngine.current?.cancelAll();
    playSound('end');
    setStats((s) => {
      const cur = s[setup.bot.id] ?? { w: 0, l: 0, d: 0 };
      const k = r.winner === null ? 'd' : r.winner === myColor ? 'w' : 'l';
      return { ...s, [setup.bot.id]: { ...cur, [k]: cur[k] + 1 } };
    });
  }, [setup.bot.id, myColor]);

  const doMove = useCallback((from: string, to: string, promotion?: string): boolean => {
    const cur = movesRef.current;
    const c = new Chess(cur.length ? cur[cur.length - 1].after : START);
    let m: Move;
    try {
      m = c.move({ from, to, promotion });
    } catch {
      playSound('illegal');
      return false;
    }
    const next = [...cur, m];
    movesRef.current = next;
    setMoves(next);
    setViewPly(null);
    setHint(null);
    setShowBestPly(null);
    if (setup.time) {
      const inc = setup.time.inc * 1000;
      setClocks((cl) => (cl && next.length > 1 ? { ...cl, [m.color]: cl[m.color] + inc } : cl));
    }

    if (c.isGameOver()) {
      if (c.isCheckmate()) finishGame({ winner: m.color, reason: 'by checkmate' });
      else if (c.isStalemate()) finishGame({ winner: null, reason: 'by stalemate' });
      else if (c.isInsufficientMaterial()) finishGame({ winner: null, reason: 'by insufficient material' });
      else if (c.isThreefoldRepetition()) finishGame({ winner: null, reason: 'by repetition' });
      else finishGame({ winner: null, reason: 'by the 50-move rule' });
    } else if (c.inCheck()) playSound('check');
    else if (m.isKingsideCastle() || m.isQueensideCastle()) playSound('castle');
    else if (m.captured) playSound('capture');
    else playSound('move');
    return true;
  }, [finishGame, setup.time]);

  const startGame = (s: Setup) => {
    const color = s.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : s.color;
    localStorage.setItem('cc.setup', JSON.stringify({ botId: s.bot.id, color: s.color, time: s.time }));
    generation.current++;
    botToken.current++;
    pending.current = new Set();
    analysisEngine.current?.newGame();
    botEngine.current?.newGame();
    setSetup(s);
    setMyColor(color);
    setOrientation(color === 'w' ? 'white' : 'black');
    setMoves([]);
    movesRef.current = [];
    setViewPly(null);
    setResult(null);
    setAnalyses({});
    setPartials({});
    setHint(null);
    setHintsUsed(0);
    setShowBestPly(null);
    setClocks(s.time ? { w: s.time.base * 1000, b: s.time.base * 1000 } : null);
    setShowNewGame(false);
    setShowGameOver(false);
    setStage('playing');
    playSound('start');
  };

  // Bot plays when it is its turn.
  useEffect(() => {
    if (stage !== 'playing' || result) return;
    const fenNow = fens[fens.length - 1];
    if (fenNow.split(' ')[1] === myColor) return;
    const eng = botEngine.current;
    if (!eng) return;
    const token = ++botToken.current;
    const started = Date.now();
    setBotThinking(true);
    chooseBotMove(eng, fenNow, setup.bot).then(async (uci) => {
      const [lo, hi] = setup.bot.thinkMs;
      const lowTime = clocks && clocks[other(myColor)] < 30000;
      const wait = (lowTime ? 150 : lo + Math.random() * (hi - lo)) - (Date.now() - started);
      if (wait > 0) await sleep(wait);
      if (token !== botToken.current) return;
      setBotThinking(false);
      if (uci) doMove(uci.slice(0, 2), uci.slice(2, 4), uci[4]);
    });
    return () => {
      botToken.current++;
      eng.cancelAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, result, fens, myColor, setup.bot]);

  // Clock ticking.
  useEffect(() => {
    if (!clocks || stage !== 'playing' || result || moves.length === 0) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = now - last;
      last = now;
      setClocks((c) => (c ? { ...c, [liveTurn]: c[liveTurn] - dt } : c));
    }, 100);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, result, livePly, clocks === null, liveTurn]);

  useEffect(() => {
    if (!clocks || !playing) return;
    if (clocks[liveTurn] <= 0) {
      setClocks((c) => (c ? { ...c, [liveTurn]: 0 } : c));
      finishGame({ winner: other(liveTurn), reason: 'on time' });
    }
  }, [clocks, liveTurn, playing, finishGame]);

  // ---------- actions ----------
  const truncateTo = (n: number) => {
    botToken.current++;
    botEngine.current?.cancelAll();
    setBotThinking(false);
    const next = movesRef.current.slice(0, n);
    movesRef.current = next;
    setMoves(next);
    setViewPly(null);
    setHint(null);
    setShowBestPly(null);
  };

  const takeback = () => {
    const cur = movesRef.current;
    let cut = cur.length - 1;
    while (cut >= 0 && cur[cut].color !== myColor) cut--;
    if (cut < 0) return;
    truncateTo(cut);
  };

  const resign = () => playing && finishGame({ winner: other(myColor), reason: 'by resignation' });

  const offerDraw = () => {
    if (!playing) return;
    const a = analysisFor(liveFen);
    const botCp = a?.lines[0] ? scoreToCp(a.lines[0].score) * (myColor === 'w' ? -1 : 1) : 0;
    if (moves.length >= 20 && botCp < 50) finishGame({ winner: null, reason: 'by agreement' });
    else setToast(`${setup.bot.name} declines the draw.`);
  };

  const copyPgn = () => {
    const c = new Chess();
    for (const m of moves) c.move(m.san);
    const botName = `${setup.bot.name} (${setup.bot.rating})`;
    c.setHeader('Event', 'Chess Coach vs Bot');
    c.setHeader('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'));
    c.setHeader('White', myColor === 'w' ? 'You' : botName);
    c.setHeader('Black', myColor === 'b' ? 'You' : botName);
    c.setHeader('Result', result ? (result.winner === 'w' ? '1-0' : result.winner === 'b' ? '0-1' : '1/2-1/2') : '*');
    navigator.clipboard.writeText(c.pgn()).then(() => setToast('PGN copied to clipboard'));
  };

  const go = useCallback((p: number) => {
    setViewPly(Math.max(0, Math.min(livePly, p)) === livePly ? null : Math.max(0, Math.min(livePly, p)));
    setShowBestPly(null);
  }, [livePly]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') go(ply - 1);
      else if (e.key === 'ArrowRight') go(ply + 1);
      else if (e.key === 'ArrowUp' || e.key === 'Home') go(0);
      else if (e.key === 'ArrowDown' || e.key === 'End') go(livePly);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, ply, livePly]);

  // ---------- what the coach shows ----------
  const reviewing = stage === 'over' || stage === 'review';
  // During play the coach talks about your latest move; otherwise about the move on screen.
  const coachPly = useMemo(() => {
    if (reviewing || !isLive) return ply;
    for (let i = moves.length - 1; i >= 0; i--) if (moves[i].color === myColor) return i + 1;
    return 0;
  }, [reviewing, isLive, ply, moves, myColor]);
  const coachMove = coachPly > 0 ? moves[coachPly - 1] : undefined;
  const coachInfo = coachPly > 0 ? moveInfo[coachPly - 1] : undefined;
  const feedbackOn = settings.showFeedback || reviewing;
  const explanation = useMemo(() => {
    if (!coachMove || !coachInfo) return null;
    return explainMove({
      fenBefore: fens[coachPly - 1], played: coachMove, classification: coachInfo.classification,
      bestUci: coachInfo.bestUci, bestPv: coachInfo.bestPv, before: coachInfo.before, after: coachInfo.after, replyPv: coachInfo.replyPv,
    });
  }, [coachMove, coachInfo, fens, coachPly]);

  const liveAnalysis = analysisFor(liveFen);
  const hintData = useMemo(() => {
    if (!hint || hint.ply !== livePly || !myTurn || !liveAnalysis?.lines[0]) return null;
    return buildHint(liveFen, liveAnalysis.lines[0].pv, liveAnalysis.lines[0].score, hint.level);
  }, [hint, livePly, myTurn, liveAnalysis, liveFen]);

  const threatInfo = useMemo(() => {
    if (!threatFen) return null;
    const a = analysisFor(threatFen);
    if (!a?.lines[0]) return { text: 'Looking for threats…', arrow: null };
    const pv = a.lines[0].pv;
    // Only call it a threat if it actually gains something compared to the current eval.
    const nowCp = current?.lines[0] ? scoreToCp(current.lines[0].score) : 0;
    const threatCp = scoreToCp(a.lines[0].score);
    const gain = (threatCp - nowCp) * (myColor === 'w' ? -1 : 1);
    if (gain < 80) return { text: 'No serious threats right now. 👍', arrow: null };
    return { text: describeThreat(threatFen, pv) ?? '', arrow: pv[0] };
  }, [threatFen, analysisFor, current, myColor]);

  const requestHint = () => {
    if (!myTurn) return;
    if (!isLive) go(livePly);
    const level = hint && hint.ply === livePly ? (Math.min(3, hint.level + 1) as 1 | 2 | 3) : 1;
    if (!hint || hint.ply !== livePly || hint.level !== level) setHintsUsed((h) => h + 1);
    setHint({ ply: livePly, level });
  };

  // ---------- board decorations ----------
  const shownMove = ply > 0 ? moves[ply - 1] : undefined;
  const shownInfo = ply > 0 ? moveInfo[ply - 1] : undefined;
  const arrows: Arrow[] = [];
  if (isLive && hintData?.arrow) arrows.push({ startSquare: hintData.arrow.from, endSquare: hintData.arrow.to, color: 'rgba(66,165,245,0.85)' });
  if (settings.showBestArrow && current?.bestMove && !(reviewing && fen === liveFen && result))
    arrows.push({ startSquare: current.bestMove.slice(0, 2), endSquare: current.bestMove.slice(2, 4), color: 'rgba(129,182,76,0.85)' });
  if (threatInfo?.arrow) arrows.push({ startSquare: threatInfo.arrow.slice(0, 2), endSquare: threatInfo.arrow.slice(2, 4), color: 'rgba(250,65,45,0.8)' });
  if (showBestPly === coachPly && coachInfo?.bestUci && coachPly === ply)
    arrows.push({ startSquare: coachInfo.bestUci.slice(0, 2), endSquare: coachInfo.bestUci.slice(2, 4), color: 'rgba(129,182,76,0.9)' });

  const showBadge = shownMove && shownInfo && feedbackOn && (reviewing || shownMove.color === myColor);
  const danger = settings.showHanging && stage !== 'setup' && (myTurn || !playing) ? hangingPieces(fen, myColor) : [];

  const material = useMemo(() => materialCount(fen), [fen]);
  const opening = useMemo(() => lookupOpening(moves.slice(0, ply).map((m) => m.san)), [moves, ply]);

  // ---------- review summary ----------
  const summary = useMemo(() => {
    const side = (c: 'w' | 'b') => {
      const infos = moveInfo.filter((x, i) => x && moves[i].color === c) as NonNullable<(typeof moveInfo)[number]>[];
      const counts: Partial<Record<Classification, number>> = {};
      for (const x of infos) counts[x.classification] = (counts[x.classification] ?? 0) + 1;
      const acc = infos.length ? infos.reduce((s, x) => s + x.accuracy, 0) / infos.length : null;
      return { counts, acc, total: moves.filter((m) => m.color === c).length, done: infos.length };
    };
    return { w: side('w'), b: side('b') };
  }, [moveInfo, moves]);

  const topColor = orientation === 'white' ? 'b' : 'w';
  const bottomColor = other(topColor);
  const playerBar = (c: 'w' | 'b') => {
    const isMe = c === myColor;
    const captured = material.captured[c];
    const diff = c === 'w' ? material.diff : -material.diff;
    return (
      <PlayerBar
        name={isMe ? 'You' : setup.bot.name}
        rating={isMe ? undefined : setup.bot.rating}
        avatar={isMe ? '🙂' : setup.bot.avatar}
        avatarBg={isMe ? '#7a8b99' : setup.bot.color}
        captured={captured}
        diff={diff}
        pieceColor={c}
        clockMs={clocks ? clocks[c] : null}
        active={playing && liveTurn === c && moves.length > 0}
        status={!isMe && botThinking ? 'thinking…' : undefined}
      />
    );
  };

  const resultTitle = result
    ? result.winner === null ? 'Draw' : result.winner === myColor ? 'You Won! 🎉' : `${setup.bot.name} Won`
    : '';

  const evalScore = current?.lines[0]?.score;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">♞ Chess Coach</div>
        <nav>
          <button className="nav-btn active">Play vs Bot</button>
          <button className="nav-btn" disabled title="Coming soon">Play Online <span className="soon">soon</span></button>
          <button className="nav-btn" disabled title="Coming soon">Puzzles <span className="soon">soon</span></button>
        </nav>
        <button className="btn primary" onClick={() => setShowNewGame(true)}>+ New Game</button>
      </header>

      <main className="layout">
        <section className="board-col">
          {playerBar(topColor)}
          <div className="board-row">
            {settings.showEval && stage !== 'setup' && <EvalBar score={evalScore} flipped={orientation === 'black'} />}
            <Board
              fen={fen}
              orientation={orientation}
              interactive={myTurn && isLive}
              myColor={myColor}
              lastMove={shownMove ? { from: shownMove.from, to: shownMove.to } : undefined}
              badge={showBadge ? { square: shownMove!.to, classification: shownInfo!.classification } : undefined}
              hintSquares={isLive ? hintData?.squares : undefined}
              dangerSquares={danger}
              arrows={arrows}
              onMove={doMove}
            />
          </div>
          {playerBar(bottomColor)}
        </section>

        <aside className="side">
          {/* Coach */}
          <div className="card coach">
            <div className="coach-head">
              <div className="avatar" style={{ background: '#81b64c' }}>🎓</div>
              <div>
                <div className="card-title">Coach</div>
                <div className="muted tiny">{opening ? opening.name : stage === 'setup' ? 'Pick a bot to start' : 'Out of book'}</div>
              </div>
            </div>

            {feedbackOn && explanation && coachInfo ? (
              <div className="feedback">
                <div className="feedback-head">
                  <ClassBadge c={coachInfo.classification} />
                  <span style={{ color: CLASS_INFO[coachInfo.classification].color, fontWeight: 700 }}>{explanation.headline}</span>
                </div>
                {explanation.detail && <p className="feedback-detail">{explanation.detail}</p>}
                <div className="btn-row">
                  {coachInfo.bestUci && coachInfo.bestUci !== coachMove?.lan && (
                    <button className="btn small" onClick={() => { go(coachPly); setShowBestPly(showBestPly === coachPly ? null : coachPly); }}>
                      {showBestPly === coachPly ? 'Hide best' : 'Show best move'}
                    </button>
                  )}
                  {playing && settings.allowTakebacks && coachMove?.color === myColor &&
                    ['inaccuracy', 'mistake', 'blunder'].includes(coachInfo.classification) && (
                    <button className="btn small primary" onClick={() => truncateTo(coachPly - 1)}>↺ Try again</button>
                  )}
                </div>
              </div>
            ) : (
              <p className="muted small">
                {stage === 'setup' ? 'Choose an opponent to begin.'
                  : coachMove && feedbackOn ? 'Analyzing your move…'
                  : myTurn ? 'Your move. Ask for a hint if you get stuck.' : playing ? `${setup.bot.name} is thinking…` : ''}
              </p>
            )}

            {playing && (
              <div className="hint-area">
                <div className="btn-row">
                  <button className="btn" disabled={!myTurn || !liveAnalysis?.lines[0] || (hint?.ply === livePly && hint.level === 3)} onClick={requestHint}>
                    💡 {hint?.ply === livePly ? (hint.level < 3 ? 'Stronger hint' : 'Hint shown') : 'Hint'}
                  </button>
                  <button className={`btn ${showThreat ? 'on' : ''}`} onClick={() => setShowThreat((v) => !v)}>⚠️ Threats</button>
                </div>
                {hintData && <p className="hint-text">{hintData.text}</p>}
                {threatInfo && myTurn && <p className="threat-text">{threatInfo.text}</p>}
                {hintsUsed > 0 && <div className="muted tiny">Hints used this game: {hintsUsed}</div>}
              </div>
            )}
          </div>

          {/* Review summary */}
          {reviewing && (
            <div className="card">
              <div className="card-title">Game Review</div>
              <EvalGraph scores={fens.map((f) => analysisFor(f)?.lines[0]?.score)} classes={moveInfo.map((x) => x?.classification)} current={ply} onSelect={go} />
              <table className="review-table">
                <thead>
                  <tr><th></th><th>{myColor === 'w' ? 'You' : setup.bot.name}</th><th>{myColor === 'b' ? 'You' : setup.bot.name}</th></tr>
                </thead>
                <tbody>
                  <tr className="acc-line"><td>Accuracy</td><td>{summary.w.acc?.toFixed(1) ?? '…'}</td><td>{summary.b.acc?.toFixed(1) ?? '…'}</td></tr>
                  {(['best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'] as Classification[]).map((c) => (
                    <tr key={c}>
                      <td><ClassBadge c={c} size={16} /> {CLASS_INFO[c].label}</td>
                      <td style={{ color: CLASS_INFO[c].color }}>{summary.w.counts[c] ?? 0}</td>
                      <td style={{ color: CLASS_INFO[c].color }}>{summary.b.counts[c] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(summary.w.done < summary.w.total || summary.b.done < summary.b.total) && <div className="muted tiny">Still analyzing some moves…</div>}
            </div>
          )}

          {/* Moves */}
          <div className="card moves-card">
            <MoveList
              moves={moves}
              info={moveInfo}
              currentPly={ply}
              onSelect={go}
              showClassFor={(c) => feedbackOn && (reviewing || c === myColor)}
              startMoveNumber={1}
            />
            <div className="nav-row">
              <button className="icon-btn" onClick={() => go(0)} title="Start">⏮</button>
              <button className="icon-btn" onClick={() => go(ply - 1)} title="Back (←)">◀</button>
              <button className="icon-btn" onClick={() => go(ply + 1)} title="Forward (→)">▶</button>
              <button className="icon-btn" onClick={() => go(livePly)} title="Latest">⏭</button>
              <button className="icon-btn" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} title="Flip board">⇅</button>
            </div>
            <div className="btn-row">
              {playing ? (
                <>
                  {settings.allowTakebacks && <button className="btn small" onClick={takeback} disabled={!moves.some((m) => m.color === myColor)}>↶ Takeback</button>}
                  <button className="btn small" onClick={offerDraw}>½ Draw</button>
                  <button className="btn small danger" onClick={resign}>⚑ Resign</button>
                </>
              ) : stage !== 'setup' ? (
                <>
                  <button className="btn small primary" onClick={() => startGame(setup)}>Rematch</button>
                  {result && stage === 'over' && <button className="btn small" onClick={() => { setStage('review'); go(0); }}>⭐ Review</button>}
                </>
              ) : null}
              {moves.length > 0 && <button className="btn small" onClick={copyPgn}>Copy PGN</button>}
            </div>
            {result && <div className="result-line">{resultTitle} — {result.reason}</div>}
          </div>

          {/* Engine */}
          {stage !== 'setup' && settings.showLines && (
            <div className="card">
              <div className="card-title">Engine lines</div>
              <EngineLines analysis={current} fen={fen} />
            </div>
          )}

          {/* Settings */}
          <details className="card settings">
            <summary className="card-title">Learning aids</summary>
            {([
              ['showEval', 'Evaluation bar'],
              ['showFeedback', 'Move feedback during the game'],
              ['showHanging', 'Highlight my undefended pieces'],
              ['showBestArrow', 'Always show best-move arrow'],
              ['showLines', 'Show engine lines'],
              ['allowTakebacks', 'Allow takebacks'],
              ['sound', 'Sound'],
            ] as [keyof Settings, string][]).map(([k, label]) => (
              <label key={k} className="toggle">
                <input type="checkbox" checked={settings[k]} onChange={(e) => setSettings({ ...settings, [k]: e.target.checked })} />
                <span>{label}</span>
              </label>
            ))}
          </details>
        </aside>
      </main>

      <footer className="footer">
        Analysis by <a href="https://stockfishchess.org" target="_blank" rel="noreferrer">Stockfish</a> via{' '}
        <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer">stockfish.js</a> (source code),
        licensed under the <a href="/engine/COPYING.txt" target="_blank" rel="noreferrer">GNU GPL v3</a>.
      </footer>

      {showNewGame && (
        <NewGameDialog initial={setup} stats={stats} onStart={startGame} onClose={stage === 'setup' ? undefined : () => setShowNewGame(false)} />
      )}
      {showGameOver && result && (
        <GameOverDialog
          title={resultTitle}
          reason={result.reason}
          accuracy={{ me: summary[myColor].acc, bot: summary[other(myColor)].acc }}
          onReview={() => { setShowGameOver(false); setStage('review'); go(0); }}
          onRematch={() => startGame(setup)}
          onNew={() => { setShowGameOver(false); setShowNewGame(true); }}
          onClose={() => setShowGameOver(false)}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
