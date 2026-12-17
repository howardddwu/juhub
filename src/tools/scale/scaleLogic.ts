/**
 * 刻度默契：房主手机上的权威状态 + 纯函数 reducer。
 * 每轮一人当出题人：私下拿到一张刻度卡（两端反义词）和一个隐藏位置 0~100，
 * 打一句提示 → 其他人在自己手机上拖滑块猜位置 → 揭晓，离得越近分越高。
 */

export type Phase = 'lobby' | 'clue' | 'guess' | 'reveal' | 'final';

export interface Player {
  id: string;
  name: string;
  color: string;
  online: boolean;
}

export interface Card {
  /** 刻度卡在题库里的下标 */
  scale: number;
  /** 隐藏位置 0~100 */
  target: number;
}

export interface Settings {
  /** 每人当几次出题人 */
  rounds: number;
}

export interface PublicState {
  phase: Phase;
  hostId: string;
  players: Player[];
  settings: Settings;
  game: number;
  order: string[];
  turn: number;
  /** 提示给出后才公开刻度（出题人换卡时别人看不到） */
  scale: number | null;
  clue: string | null;
  guessed: string[];
  /** 揭晓时才公开 */
  guesses: Record<string, number> | null;
  target: number | null;
  scores: Record<string, number>;
  lastRound: Record<string, number> | null;
}

export interface HostState {
  pub: PublicState;
  card: Card | null;
  guesses: Record<string, number>;
}

export const PLAYER_COLORS = ['#ef4444', '#3b82f6', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#db2777', '#4b5563', '#65a30d', '#7c3aed', '#ea580c', '#0d9488'];
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;

/** 计分带：离目标 ≤3 得 5 分，≤8 得 3 分，≤14 得 1 分 */
export const BANDS: [number, number][] = [
  [3, 5],
  [8, 3],
  [14, 1],
];

export function guessPoints(target: number, guess: number): number {
  const d = Math.abs(target - guess);
  for (const [w, pts] of BANDS) if (d <= w) return pts;
  return 0;
}

/** 出题人得分：猜的人平均分（四舍五入）—— 提示给得好，大家都近，出题人也高 */
export function cuerPoints(target: number, guesses: number[]): number {
  if (guesses.length === 0) return 0;
  const sum = guesses.reduce((a, g) => a + guessPoints(target, g), 0);
  return Math.round(sum / guesses.length);
}

export type Action =
  | { type: 'join'; id: string; name: string }
  | { type: 'leave'; id: string }
  | { type: 'kick'; by: string; id: string }
  | { type: 'settings'; by: string; settings: Settings }
  | { type: 'start'; by: string; order: string[]; card: Card }
  | { type: 'redraw'; by: string; card: Card }
  | { type: 'clue'; by: string; text: string }
  | { type: 'guess'; by: string; value: number }
  | { type: 'reveal'; by: string }
  | { type: 'next'; by: string; card: Card }
  | { type: 'toLobby'; by: string };

export function createHost(hostId: string, hostName: string): HostState {
  return {
    pub: {
      phase: 'lobby',
      hostId,
      players: [{ id: hostId, name: hostName, color: PLAYER_COLORS[0], online: true }],
      settings: { rounds: 1 },
      game: 0,
      order: [],
      turn: 0,
      scale: null,
      clue: null,
      guessed: [],
      guesses: null,
      target: null,
      scores: {},
      lastRound: null,
    },
    card: null,
    guesses: {},
  };
}

export function currentCuer(pub: PublicState): string | null {
  if (pub.phase === 'lobby' || pub.phase === 'final' || pub.order.length === 0) return null;
  return pub.order[pub.turn % pub.order.length];
}

export const totalTurns = (pub: PublicState) => pub.order.length * pub.settings.rounds;

/** 这一轮要猜的人：除出题人外、本局开始时就在的人 */
export function guessersOf(pub: PublicState): string[] {
  const cuer = currentCuer(pub);
  return pub.order.filter((id) => id !== cuer);
}

function nextColor(players: Player[]): string {
  const used = new Set(players.map((p) => p.color));
  return PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[players.length % PLAYER_COLORS.length];
}

const clampCard = (c: Card): Card => ({ scale: Math.max(0, Math.floor(c.scale)), target: Math.min(100, Math.max(0, Math.round(c.target))) });

function toReveal(s: HostState): HostState {
  const pub = s.pub;
  const cuer = currentCuer(pub)!;
  const target = s.card!.target;
  const round: Record<string, number> = {};
  for (const [id, g] of Object.entries(s.guesses)) round[id] = guessPoints(target, g);
  round[cuer] = cuerPoints(target, Object.values(s.guesses));
  const scores = { ...pub.scores };
  for (const [id, v] of Object.entries(round)) scores[id] = (scores[id] ?? 0) + v;
  return {
    ...s,
    pub: { ...pub, phase: 'reveal', guesses: { ...s.guesses }, target, scores, lastRound: round },
  };
}

function newTurn(pub: PublicState, turn: number): PublicState {
  return { ...pub, phase: 'clue', turn, scale: null, clue: null, guessed: [], guesses: null, target: null, lastRound: null };
}

export function reduce(s: HostState, a: Action): HostState {
  const pub = s.pub;
  const isHost = (by: string) => by === pub.hostId;
  const cuer = currentCuer(pub);

  switch (a.type) {
    case 'join': {
      const name = a.name.trim().slice(0, 12);
      if (!name) return s;
      if (pub.players.some((p) => p.id === a.id)) {
        return {
          ...s,
          pub: {
            ...pub,
            players: pub.players.map((p) => (p.id === a.id ? { ...p, online: true, name: pub.phase === 'lobby' ? name : p.name } : p)),
          },
        };
      }
      if (pub.phase !== 'lobby' || pub.players.length >= MAX_PLAYERS) return s;
      let finalName = name;
      let n = 2;
      while (pub.players.some((p) => p.name === finalName)) finalName = `${name}${n++}`;
      return { ...s, pub: { ...pub, players: [...pub.players, { id: a.id, name: finalName, color: nextColor(pub.players), online: true }] } };
    }

    case 'leave':
      if (pub.phase === 'lobby' && a.id !== pub.hostId) return { ...s, pub: { ...pub, players: pub.players.filter((p) => p.id !== a.id) } };
      return { ...s, pub: { ...pub, players: pub.players.map((p) => (p.id === a.id ? { ...p, online: false } : p)) } };

    case 'kick':
      if (!isHost(a.by) || a.id === pub.hostId || pub.phase !== 'lobby') return s;
      return { ...s, pub: { ...pub, players: pub.players.filter((p) => p.id !== a.id) } };

    case 'settings': {
      if (!isHost(a.by) || pub.phase !== 'lobby') return s;
      return { ...s, pub: { ...pub, settings: { rounds: Math.min(3, Math.max(1, Math.round(a.settings.rounds))) } } };
    }

    case 'start': {
      if (!isHost(a.by) || (pub.phase !== 'lobby' && pub.phase !== 'final')) return s;
      if (pub.players.length < MIN_PLAYERS) return s;
      const ids = new Set(pub.players.map((p) => p.id));
      const order = a.order.filter((id) => ids.has(id));
      if (order.length !== pub.players.length) return s;
      const scores = Object.fromEntries(order.map((id) => [id, 0]));
      return { card: clampCard(a.card), guesses: {}, pub: newTurn({ ...pub, game: pub.game + 1, order, scores }, 0) };
    }

    case 'redraw':
      if (pub.phase !== 'clue' || a.by !== cuer) return s;
      return { ...s, card: clampCard(a.card) };

    case 'clue': {
      const text = a.text.trim().slice(0, 40);
      if (pub.phase !== 'clue' || a.by !== cuer || !text || !s.card) return s;
      return { ...s, pub: { ...pub, phase: 'guess', scale: s.card.scale, clue: text } };
    }

    case 'guess': {
      if (pub.phase !== 'guess' || !guessersOf(pub).includes(a.by)) return s;
      const value = Math.min(100, Math.max(0, Math.round(a.value)));
      const guesses = { ...s.guesses, [a.by]: value };
      const next = { ...s, guesses, pub: { ...pub, guessed: Object.keys(guesses) } };
      // 在线的猜题人都交了就自动揭晓（掉线的人不等）
      const waiting = guessersOf(pub).filter((id) => !(id in guesses) && pub.players.find((p) => p.id === id)?.online);
      return waiting.length === 0 ? toReveal(next) : next;
    }

    case 'reveal':
      if (pub.phase !== 'guess' || (!isHost(a.by) && a.by !== cuer)) return s;
      return toReveal(s);

    case 'next': {
      if (pub.phase !== 'reveal' || (!isHost(a.by) && a.by !== cuer)) return s;
      const turn = pub.turn + 1;
      if (turn >= totalTurns(pub)) return { ...s, card: null, guesses: {}, pub: { ...pub, phase: 'final', turn } };
      return { card: clampCard(a.card), guesses: {}, pub: newTurn(pub, turn) };
    }

    case 'toLobby':
      if (!isHost(a.by)) return s;
      return { card: null, guesses: {}, pub: { ...newTurn(pub, 0), phase: 'lobby', order: [], scores: {} } };
  }
}

export function shuffle<T>(arr: T[], rand = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 抽一张刻度卡；目标位置避开最两端（5~95），太靠边的话提示没意思 */
export function drawCard(scaleCount: number, avoid?: number, rand = Math.random): Card {
  let scale = Math.floor(rand() * scaleCount);
  if (scaleCount > 1 && scale === avoid) scale = (scale + 1) % scaleCount;
  return { scale, target: 5 + Math.round(rand() * 90) };
}
