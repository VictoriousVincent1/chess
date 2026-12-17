// Thin UCI wrapper around the Stockfish WASM build running in a Web Worker.
// Jobs run one at a time; scores are normalised to White's point of view.

export type Score = { cp?: number; mate?: number };

export type EngineLine = {
  multipv: number;
  depth: number;
  score: Score; // White POV
  pv: string[]; // UCI moves
};

export type AnalysisResult = {
  fen: string;
  depth: number;
  lines: EngineLine[];
  bestMove: string | null;
};

export type AnalyzeOptions = {
  depth?: number;
  movetime?: number;
  multipv?: number;
  skill?: number; // 0..20
  onUpdate?: (partial: AnalysisResult) => void;
};

type Job = {
  fen: string;
  opts: AnalyzeOptions;
  resolve: (r: AnalysisResult | null) => void;
  lines: Map<number, EngineLine>;
  depth: number;
  cancelled: boolean;
};

const ENGINE_URL = '/engine/stockfish-19-lite-single.js';

export class StockfishEngine {
  private worker: Worker;
  private ready: Promise<void>;
  private queue: Job[] = [];
  private current: Job | null = null;
  private lastMultiPv = -1;
  private lastSkill = -1;
  private readyResolve!: () => void;

  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.ready = new Promise((res) => (this.readyResolve = res));
    this.worker.onmessage = (e) => this.onLine(String(e.data));
    this.send('uci');
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd);
  }

  private onLine(line: string) {
    if (line === 'uciok') {
      this.send('setoption name Hash value 32');
      this.send('isready');
      return;
    }
    if (line === 'readyok') {
      this.readyResolve();
      return;
    }
    const job = this.current;
    if (!job) return;

    if (line.startsWith('info') && line.includes(' pv ')) {
      if (line.includes('lowerbound') || line.includes('upperbound')) return;
      const parsed = parseInfo(line, job.fen);
      if (!parsed) return;
      job.lines.set(parsed.multipv, parsed);
      job.depth = Math.max(job.depth, parsed.depth);
      if (job.opts.onUpdate && !job.cancelled && parsed.multipv === 1) {
        job.opts.onUpdate(this.snapshot(job, null));
      }
    } else if (line.startsWith('bestmove')) {
      const best = line.split(' ')[1];
      const result = this.snapshot(job, best && best !== '(none)' ? best : null);
      this.current = null;
      job.resolve(job.cancelled ? null : result);
      this.pump();
    }
  }

  private snapshot(job: Job, bestMove: string | null): AnalysisResult {
    const lines = [...job.lines.values()]
      .filter((l) => l.depth >= job.depth - 1)
      .sort((a, b) => a.multipv - b.multipv);
    return { fen: job.fen, depth: job.depth, lines, bestMove: bestMove ?? lines[0]?.pv[0] ?? null };
  }

  private async pump() {
    if (this.current || this.queue.length === 0) return;
    await this.ready;
    if (this.current) return;
    const job = this.queue.shift();
    if (!job) return;
    if (job.cancelled) {
      job.resolve(null);
      this.pump();
      return;
    }
    this.current = job;
    const multipv = job.opts.multipv ?? 1;
    const skill = job.opts.skill ?? 20;
    if (multipv !== this.lastMultiPv) {
      this.send(`setoption name MultiPV value ${multipv}`);
      this.lastMultiPv = multipv;
    }
    if (skill !== this.lastSkill) {
      this.send(`setoption name Skill Level value ${skill}`);
      this.lastSkill = skill;
    }
    this.send(`position fen ${job.fen}`);
    if (job.opts.movetime) this.send(`go movetime ${job.opts.movetime}`);
    else this.send(`go depth ${job.opts.depth ?? 12}`);
  }

  analyze(fen: string, opts: AnalyzeOptions = {}): Promise<AnalysisResult | null> {
    return new Promise((resolve) => {
      this.queue.push({ fen, opts, resolve, lines: new Map(), depth: 0, cancelled: false });
      this.pump();
    });
  }

  /** Cancel queued and running jobs. Their promises resolve with null. */
  cancelAll() {
    for (const j of this.queue) {
      j.cancelled = true;
      j.resolve(null);
    }
    this.queue = [];
    if (this.current) {
      this.current.cancelled = true;
      this.send('stop');
    }
  }

  newGame() {
    this.cancelAll();
    this.send('ucinewgame');
  }

  terminate() {
    this.worker.terminate();
  }
}

function parseInfo(line: string, fen: string): EngineLine | null {
  const t = line.split(' ');
  let depth = 0;
  let multipv = 1;
  let score: Score | null = null;
  let pv: string[] = [];
  for (let i = 0; i < t.length; i++) {
    switch (t[i]) {
      case 'depth':
        depth = parseInt(t[++i], 10);
        break;
      case 'multipv':
        multipv = parseInt(t[++i], 10);
        break;
      case 'score': {
        const kind = t[++i];
        const v = parseInt(t[++i], 10);
        score = kind === 'mate' ? { mate: v } : { cp: v };
        break;
      }
      case 'pv':
        pv = t.slice(i + 1);
        i = t.length;
        break;
    }
  }
  if (!score || pv.length === 0) return null;
  // Engine reports from side-to-move POV; flip to White POV.
  const blackToMove = fen.split(' ')[1] === 'b';
  if (blackToMove) {
    if (score.cp !== undefined) score = { cp: -score.cp };
    else if (score.mate !== undefined) score = { mate: -score.mate };
  }
  return { depth, multipv, score, pv };
}
