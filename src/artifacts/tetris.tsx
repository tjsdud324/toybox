import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Play, Pause, RotateCw, RefreshCw, Volume2, VolumeX } from 'lucide-react';

export const metadata = {
  title: 'Tetris',
  description: '클래식 테트리스 게임. 방향키로 조작하고 줄을 채워 점수를 쌓아보세요.',
  type: 'react' as const,
  tags: ['game', 'tetris', 'classic', 'puzzle'],
  createdAt: '2026-07-15T00:00:00Z',
  updatedAt: '2026-07-15T00:00:00Z',
};

const COLS = 10;
const ROWS = 20;
const CELL = 28;

type Cell = string | null;
type Board = Cell[][];

const COLORS: Record<string, string> = {
  I: '#22d3ee',
  O: '#facc15',
  T: '#a855f7',
  S: '#4ade80',
  Z: '#f87171',
  J: '#60a5fa',
  L: '#fb923c',
};

const SHAPES: Record<string, number[][][]> = {
  I: [
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[2, 0], [2, 1], [2, 2], [2, 3]],
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[1, 0], [1, 1], [1, 2], [1, 3]],
  ],
  O: [
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
  ],
  T: [
    [[1, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [1, 2]],
    [[1, 0], [0, 1], [1, 1], [1, 2]],
  ],
  S: [
    [[1, 0], [2, 0], [0, 1], [1, 1]],
    [[1, 0], [1, 1], [2, 1], [2, 2]],
    [[1, 1], [2, 1], [0, 2], [1, 2]],
    [[0, 0], [0, 1], [1, 1], [1, 2]],
  ],
  Z: [
    [[0, 0], [1, 0], [1, 1], [2, 1]],
    [[2, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [1, 2], [2, 2]],
    [[1, 0], [0, 1], [1, 1], [0, 2]],
  ],
  J: [
    [[0, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [2, 2]],
    [[1, 0], [1, 1], [0, 2], [1, 2]],
  ],
  L: [
    [[2, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [1, 2], [2, 2]],
    [[0, 1], [1, 1], [2, 1], [0, 2]],
    [[0, 0], [1, 0], [1, 1], [1, 2]],
  ],
};

const PIECE_KEYS = Object.keys(SHAPES);

interface ActivePiece {
  type: string;
  rotation: number;
  x: number;
  y: number;
}

function makeEmptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));
}

function randomBag(): string[] {
  const bag = [...PIECE_KEYS];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

function getCells(piece: ActivePiece): number[][] {
  return SHAPES[piece.type][piece.rotation].map(([dx, dy]) => [piece.x + dx, piece.y + dy]);
}

function isValid(board: Board, piece: ActivePiece): boolean {
  return getCells(piece).every(([x, y]) => {
    if (x < 0 || x >= COLS || y >= ROWS) return false;
    if (y < 0) return true;
    return board[y][x] === null;
  });
}

function mergePiece(board: Board, piece: ActivePiece): Board {
  const next = board.map(row => [...row]);
  getCells(piece).forEach(([x, y]) => {
    if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
      next[y][x] = piece.type;
    }
  });
  return next;
}

function clearLines(board: Board): { board: Board; cleared: number } {
  const remaining = board.filter(row => row.some(cell => cell === null));
  const cleared = ROWS - remaining.length;
  const newRows = Array.from({ length: cleared }, () => Array<Cell>(COLS).fill(null));
  return { board: [...newRows, ...remaining], cleared };
}

const LINES_PER_LEVEL = 10;
const SCORE_TABLE = [0, 100, 300, 500, 800];

function dropSpeed(level: number): number {
  return Math.max(100, 1000 - (level - 1) * 90);
}

const DANGER_ROWS = 4;

interface BeepOptions {
  type?: OscillatorType;
  volume?: number;
  when?: number;
  slideTo?: number;
}

function useTetrisSound() {
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const unlock = useCallback(() => {
    if (!ctxRef.current) {
      const Ctx = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
      const ctx = new Ctx();
      const master = ctx.createGain();
      master.gain.value = 0.4;
      master.connect(ctx.destination);
      ctxRef.current = ctx;
      masterRef.current = master;
    }
    if (ctxRef.current.state === 'suspended') {
      ctxRef.current.resume();
    }
  }, []);

  const getNoiseBuffer = useCallback((ctx: AudioContext) => {
    if (!noiseBufferRef.current) {
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noiseBufferRef.current = buffer;
    }
    return noiseBufferRef.current;
  }, []);

  const beep = useCallback((freq: number, duration: number, opts: BeepOptions = {}) => {
    if (mutedRef.current || !ctxRef.current || !masterRef.current) return;
    const ctx = ctxRef.current;
    const t0 = ctx.currentTime + (opts.when ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'square';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + duration);
    const gain = ctx.createGain();
    const vol = opts.volume ?? 0.2;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(masterRef.current);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }, []);

  const thud = useCallback((duration: number, freq: number, volume: number, when = 0) => {
    if (mutedRef.current || !ctxRef.current || !masterRef.current) return;
    const ctx = ctxRef.current;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterRef.current);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }, [getNoiseBuffer]);

  const playMove = useCallback(() => beep(180, 0.035, { type: 'square', volume: 0.06 }), [beep]);
  const playRotate = useCallback(() => beep(340, 0.05, { type: 'square', volume: 0.08 }), [beep]);
  const playSoftDrop = useCallback(() => beep(120, 0.03, { type: 'square', volume: 0.05 }), [beep]);
  const playHardDrop = useCallback(() => thud(0.16, 160, 0.35), [thud]);
  const playLock = useCallback(() => thud(0.08, 500, 0.12), [thud]);

  const playLineClear = useCallback((n: number) => {
    const notes = [220, 261.63, 329.63, 392, 493.88];
    if (n >= 4) {
      notes.forEach((f, i) => beep(f, 0.12, { type: 'square', volume: 0.18, when: i * 0.05 }));
      beep(880, 0.25, { type: 'sawtooth', volume: 0.15, when: notes.length * 0.05 });
      thud(0.2, 300, 0.25, notes.length * 0.05);
    } else {
      for (let i = 0; i < n; i++) {
        beep(notes[i], 0.1, { type: 'square', volume: 0.15, when: i * 0.06 });
      }
    }
  }, [beep, thud]);

  const playLevelUp = useCallback(() => {
    beep(220, 0.25, { type: 'triangle', volume: 0.18, slideTo: 660 });
  }, [beep]);

  const playGameOver = useCallback(() => {
    const notes = [329.63, 293.66, 246.94, 196];
    notes.forEach((f, i) => beep(f, 0.3, { type: 'square', volume: 0.16, when: i * 0.22 }));
    thud(0.8, 70, 0.3, notes.length * 0.22);
  }, [beep, thud]);

  const playHeartbeat = useCallback(() => {
    thud(0.12, 90, 0.32, 0);
    thud(0.1, 80, 0.24, 0.16);
  }, [thud]);

  const toggleMute = useCallback(() => setMuted(m => !m), []);

  return {
    unlock, muted, toggleMute,
    playMove, playRotate, playSoftDrop, playHardDrop, playLock,
    playLineClear, playLevelUp, playGameOver, playHeartbeat,
  };
}

const TetrisGame: React.FC = () => {
  const [board, setBoard] = useState<Board>(makeEmptyBoard);
  const [queue, setQueue] = useState<string[]>(() => [...randomBag(), ...randomBag()]);
  const [active, setActive] = useState<ActivePiece | null>(null);
  const [score, setScore] = useState(0);
  const [lines, setLines] = useState(0);
  const [level, setLevel] = useState(1);
  const [gameOver, setGameOver] = useState(false);
  const [paused, setPaused] = useState(false);
  const [started, setStarted] = useState(false);

  const boardRef = useRef(board);
  boardRef.current = board;
  const activeRef = useRef(active);
  activeRef.current = active;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const gameOverRef = useRef(gameOver);
  gameOverRef.current = gameOver;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const {
    unlock, muted, toggleMute,
    playMove, playRotate, playSoftDrop, playHardDrop, playLock,
    playLineClear, playLevelUp, playGameOver, playHeartbeat,
  } = useTetrisSound();

  const danger = useMemo(
    () => board.slice(0, DANGER_ROWS).some(row => row.some(cell => cell !== null)),
    [board]
  );

  const prevLevelRef = useRef(level);
  useEffect(() => {
    if (started && !gameOver && level > prevLevelRef.current) {
      playLevelUp();
    }
    prevLevelRef.current = level;
  }, [level, started, gameOver, playLevelUp]);

  useEffect(() => {
    if (!started || gameOver || paused || !danger) return;
    const period = Math.max(280, 700 - (level - 1) * 30);
    const id = setInterval(() => {
      playHeartbeat();
    }, period);
    return () => clearInterval(id);
  }, [started, gameOver, paused, danger, level, playHeartbeat]);

  const spawnPiece = useCallback((q: string[]): { piece: ActivePiece; queue: string[] } => {
    let nextQueue = [...q];
    if (nextQueue.length < 8) nextQueue = [...nextQueue, ...randomBag()];
    const type = nextQueue[0];
    nextQueue = nextQueue.slice(1);
    const piece: ActivePiece = { type, rotation: 0, x: 0, y: type === 'I' ? -1 : -1 };
    return { piece, queue: nextQueue };
  }, []);

  const resetGame = useCallback(() => {
    unlock();
    const initialQueue = [...randomBag(), ...randomBag()];
    const { piece, queue: q } = spawnPiece(initialQueue);
    setBoard(makeEmptyBoard());
    setQueue(q);
    setActive(piece);
    setScore(0);
    setLines(0);
    setLevel(1);
    setGameOver(false);
    setPaused(false);
    setStarted(true);
  }, [spawnPiece, unlock]);

  const lockPiece = useCallback((piece: ActivePiece) => {
    const merged = mergePiece(boardRef.current, piece);
    const { board: cleared, cleared: n } = clearLines(merged);
    if (n > 0) {
      playLineClear(n);
      setScore(s => s + SCORE_TABLE[n] * level);
      setLines(l => {
        const newLines = l + n;
        setLevel(1 + Math.floor(newLines / LINES_PER_LEVEL));
        return newLines;
      });
    } else {
      playLock();
    }
    setBoard(cleared);

    const { piece: nextPiece, queue: nextQueue } = spawnPiece(queueRef.current);
    if (!isValid(cleared, nextPiece)) {
      setGameOver(true);
      setActive(null);
      playGameOver();
    } else {
      setActive(nextPiece);
      setQueue(nextQueue);
    }
  }, [level, spawnPiece, playLineClear, playLock, playGameOver]);

  const tryMove = useCallback((dx: number, dy: number): boolean => {
    const piece = activeRef.current;
    if (!piece || gameOverRef.current || pausedRef.current) return false;
    const moved = { ...piece, x: piece.x + dx, y: piece.y + dy };
    if (isValid(boardRef.current, moved)) {
      setActive(moved);
      playMove();
      return true;
    }
    return false;
  }, [playMove]);

  const softDrop = useCallback((manual = false) => {
    const piece = activeRef.current;
    if (!piece || gameOverRef.current || pausedRef.current) return;
    const moved = { ...piece, y: piece.y + 1 };
    if (isValid(boardRef.current, moved)) {
      setActive(moved);
      setScore(s => s + 1);
      if (manual) playSoftDrop();
    } else {
      lockPiece(piece);
    }
  }, [lockPiece, playSoftDrop]);

  const hardDrop = useCallback(() => {
    const piece = activeRef.current;
    if (!piece || gameOverRef.current || pausedRef.current) return;
    let dropped = piece;
    let dist = 0;
    while (isValid(boardRef.current, { ...dropped, y: dropped.y + 1 })) {
      dropped = { ...dropped, y: dropped.y + 1 };
      dist++;
    }
    setScore(s => s + dist * 2);
    playHardDrop();
    lockPiece(dropped);
  }, [lockPiece, playHardDrop]);

  const rotate = useCallback(() => {
    const piece = activeRef.current;
    if (!piece || gameOverRef.current || pausedRef.current) return;
    const nextRotation = (piece.rotation + 1) % 4;
    const kicks = [0, -1, 1, -2, 2];
    for (const kick of kicks) {
      const candidate = { ...piece, rotation: nextRotation, x: piece.x + kick };
      if (isValid(boardRef.current, candidate)) {
        setActive(candidate);
        playRotate();
        return;
      }
    }
  }, [playRotate]);

  useEffect(() => {
    if (!started || gameOver || paused) return;
    const interval = setInterval(() => {
      softDrop();
    }, dropSpeed(level));
    return () => clearInterval(interval);
  }, [started, gameOver, paused, level, softDrop]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!started) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === 'p' || e.key === 'P') {
        setPaused(p => !p);
        return;
      }
      if (gameOverRef.current || pausedRef.current) return;
      switch (e.key) {
        case 'ArrowLeft':
          tryMove(-1, 0);
          break;
        case 'ArrowRight':
          tryMove(1, 0);
          break;
        case 'ArrowDown':
          softDrop(true);
          break;
        case 'ArrowUp':
          rotate();
          break;
        case ' ':
          hardDrop();
          break;
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [started, tryMove, softDrop, rotate, hardDrop]);

  const ghostPiece = (() => {
    if (!active) return null;
    let ghost = active;
    while (isValid(boardRef.current, { ...ghost, y: ghost.y + 1 })) {
      ghost = { ...ghost, y: ghost.y + 1 };
    }
    return ghost;
  })();

  const displayBoard: Board = board.map(row => [...row]);
  if (ghostPiece) {
    getCells(ghostPiece).forEach(([x, y]) => {
      if (y >= 0 && y < ROWS && x >= 0 && x < COLS && displayBoard[y][x] === null) {
        displayBoard[y][x] = `ghost-${ghostPiece.type}`;
      }
    });
  }
  if (active) {
    getCells(active).forEach(([x, y]) => {
      if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
        displayBoard[y][x] = active.type;
      }
    });
  }

  const nextPieces = queue.slice(0, 3);

  return (
    <div className="p-6 flex flex-col items-center gap-6">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Tetris</h1>
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleMute}
          aria-label={muted ? '소리 켜기' : '소리 끄기'}
          className="h-8 w-8"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </Button>
      </div>

      <div className="flex flex-col md:flex-row gap-6 items-start">
        <div className="relative">
          <div
            className={`grid bg-slate-900 border-2 rounded-md overflow-hidden transition-colors ${
              danger ? 'border-red-500 animate-pulse' : 'border-slate-700'
            }`}
            style={{
              gridTemplateColumns: `repeat(${COLS}, ${CELL}px)`,
              gridTemplateRows: `repeat(${ROWS}, ${CELL}px)`,
            }}
          >
            {displayBoard.map((row, y) =>
              row.map((cell, x) => {
                const isGhost = typeof cell === 'string' && cell.startsWith('ghost-');
                const colorKey = isGhost ? cell.replace('ghost-', '') : cell;
                return (
                  <div
                    key={`${x}-${y}`}
                    style={{
                      width: CELL,
                      height: CELL,
                      backgroundColor: cell ? COLORS[colorKey as string] : 'transparent',
                      opacity: isGhost ? 0.25 : 1,
                      border: cell ? '1px solid rgba(0,0,0,0.25)' : '1px solid rgba(255,255,255,0.03)',
                    }}
                  />
                );
              })
            )}
          </div>

          {(!started || gameOver || paused) && (
            <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-3 rounded-md">
              {!started && (
                <>
                  <p className="text-white font-semibold">방향키로 조작하세요</p>
                  <Button onClick={resetGame} className="gap-2">
                    <Play className="w-4 h-4" /> 시작하기
                  </Button>
                </>
              )}
              {started && gameOver && (
                <>
                  <p className="text-white text-xl font-bold">게임 오버</p>
                  <p className="text-white/80 text-sm">점수: {score}</p>
                  <Button onClick={resetGame} className="gap-2">
                    <RefreshCw className="w-4 h-4" /> 다시 시작
                  </Button>
                </>
              )}
              {started && !gameOver && paused && (
                <>
                  <p className="text-white font-semibold">일시정지</p>
                  <Button onClick={() => setPaused(false)} className="gap-2">
                    <Play className="w-4 h-4" /> 계속하기
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 w-full md:w-56">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">점수</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{score}</div>
              <div className="flex gap-2 mt-2">
                <Badge variant="secondary">레벨 {level}</Badge>
                <Badge variant="secondary">{lines}줄</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">다음 블록</CardTitle>
            </CardHeader>
            <CardContent className="flex gap-3">
              {nextPieces.map((type, i) => (
                <MiniPreview key={i} type={type} />
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">조작법</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-1">
              <div>← → : 이동</div>
              <div>↑ : 회전</div>
              <div>↓ : 소프트 드롭</div>
              <div>Space : 하드 드롭</div>
              <div>P : 일시정지</div>
            </CardContent>
          </Card>

          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={rotate} disabled={!started || gameOver} className="gap-1">
              <RotateCw className="w-4 h-4" /> 회전
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPaused(p => !p)}
              disabled={!started || gameOver}
              className="gap-1"
            >
              <Pause className="w-4 h-4" /> {paused ? '재개' : '일시정지'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

const MiniPreview: React.FC<{ type: string }> = ({ type }) => {
  const cells = SHAPES[type][0];
  const size = 16;
  return (
    <div
      className="grid bg-slate-900 rounded"
      style={{ gridTemplateColumns: `repeat(4, ${size}px)`, gridTemplateRows: `repeat(4, ${size}px)` }}
    >
      {Array.from({ length: 16 }, (_, i) => {
        const x = i % 4;
        const y = Math.floor(i / 4);
        const filled = cells.some(([cx, cy]) => cx === x && cy === y);
        return (
          <div
            key={i}
            style={{
              width: size,
              height: size,
              backgroundColor: filled ? COLORS[type] : 'transparent',
            }}
          />
        );
      })}
    </div>
  );
};

export default TetrisGame;
