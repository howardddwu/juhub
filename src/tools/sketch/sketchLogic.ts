/**
 * 画中有鬼：房主手机上的权威游戏状态 + 纯函数 reducer（无网络、无 React），方便单测。
 * 房主收到各玩家的动作 → reduce → 把公开状态广播给所有人；每人的词单独私发。
 */

export type Phase = 'lobby' | 'draw' | 'vote' | 'result';

export interface Player {
  /** 客户端在 localStorage 里的随机 id，刷新重连后不变 */
  id: string;
  name: string;
  color: string;
  online: boolean;
}

export interface Stroke {
  playerId: string;
  color: string;
  /** 归一化坐标 0~1，[x, y] 依次排列 */
  pts: number[];
}

export interface Settings {
  /** 每人轮几圈 */
  rounds: number;
  /** true = 每回合只能画一笔，抬手自动轮到下一个 */
  oneStroke: boolean;
}

export interface PublicState {
  phase: Phase;
  hostId: string;
  players: Player[];
  settings: Settings;
  /** 第几局（用于区分不同局的私发词） */
  game: number;
  turnOrder: string[];
  turn: number;
  strokes: Stroke[];
  /** 投票阶段只公开「谁投过了」，揭晓时才公开投给谁 */
  voted: string[];
  votes: Record<string, string> | null;
  /** 揭晓时才公开 */
  spyId: string | null;
  word: string | null;
}

/** 房主私有：不会广播的部分 */
export interface HostState {
  pub: PublicState;
  spyId: string | null;
  word: string | null;
  votes: Record<string, string>;
}

export const PLAYER_COLORS = ['#ef4444', '#3b82f6', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#db2777', '#4b5563', '#65a30d', '#7c3aed'];

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;

export type Action =
  | { type: 'join'; id: string; name: string }
  | { type: 'leave'; id: string }
  | { type: 'kick'; by: string; id: string }
  | { type: 'settings'; by: string; settings: Settings }
  | { type: 'start'; by: string; word: string; spyId: string; order: string[] }
  | { type: 'stroke'; by: string; pts: number[] }
  | { type: 'undo'; by: string }
  | { type: 'endTurn'; by: string }
  | { type: 'vote'; by: string; target: string }
  | { type: 'reveal'; by: string }
  | { type: 'toLobby'; by: string };

export function createHost(hostId: string, hostName: string): HostState {
  return {
    pub: {
      phase: 'lobby',
      hostId,
      players: [{ id: hostId, name: hostName, color: PLAYER_COLORS[0], online: true }],
      settings: { rounds: 2, oneStroke: true },
      game: 0,
      turnOrder: [],
      turn: 0,
      strokes: [],
      voted: [],
      votes: null,
      spyId: null,
      word: null,
    },
    spyId: null,
    word: null,
    votes: {},
  };
}

/** 当前该谁画（不在画画阶段返回 null） */
export function currentDrawer(pub: PublicState): string | null {
  if (pub.phase !== 'draw' || pub.turnOrder.length === 0) return null;
  return pub.turnOrder[pub.turn % pub.turnOrder.length];
}

export function totalTurns(pub: PublicState): number {
  return pub.turnOrder.length * pub.settings.rounds;
}

function nextColor(players: Player[]): string {
  const used = new Set(players.map((p) => p.color));
  return PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[players.length % PLAYER_COLORS.length];
}

/** 计票：返回得票最多的人（平票返回多个） */
export function tally(votes: Record<string, string>): { counts: Record<string, number>; top: string[] } {
  const counts: Record<string, number> = {};
  for (const t of Object.values(votes)) counts[t] = (counts[t] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((k) => counts[k] === max && max > 0);
  return { counts, top };
}

/** 平民赢 = 卧底是唯一得票最多的人 */
export function civiliansWin(votes: Record<string, string>, spyId: string): boolean {
  const { top } = tally(votes);
  return top.length === 1 && top[0] === spyId;
}

function toResult(s: HostState): HostState {
  return {
    ...s,
    pub: { ...s.pub, phase: 'result', votes: { ...s.votes }, spyId: s.spyId, word: s.word },
  };
}

export function reduce(s: HostState, a: Action): HostState {
  const pub = s.pub;
  const isHost = (by: string) => by === pub.hostId;

  switch (a.type) {
    case 'join': {
      const name = a.name.trim().slice(0, 12);
      if (!name) return s;
      const existing = pub.players.find((p) => p.id === a.id);
      if (existing) {
        // 重连：恢复在线，允许改名（仅大厅）
        return {
          ...s,
          pub: {
            ...pub,
            players: pub.players.map((p) =>
              p.id === a.id ? { ...p, online: true, name: pub.phase === 'lobby' ? name : p.name } : p,
            ),
          },
        };
      }
      // 开局后不让新人进（不然没有词）；满员也不让进
      if (pub.phase !== 'lobby' || pub.players.length >= MAX_PLAYERS) return s;
      let finalName = name;
      let n = 2;
      while (pub.players.some((p) => p.name === finalName)) finalName = `${name}${n++}`;
      return {
        ...s,
        pub: { ...pub, players: [...pub.players, { id: a.id, name: finalName, color: nextColor(pub.players), online: true }] },
      };
    }

    case 'leave': {
      if (pub.phase === 'lobby' && a.id !== pub.hostId) {
        return { ...s, pub: { ...pub, players: pub.players.filter((p) => p.id !== a.id) } };
      }
      // 游戏中掉线只标记离线，等他重连
      return { ...s, pub: { ...pub, players: pub.players.map((p) => (p.id === a.id ? { ...p, online: false } : p)) } };
    }

    case 'kick': {
      if (!isHost(a.by) || a.id === pub.hostId || pub.phase !== 'lobby') return s;
      return { ...s, pub: { ...pub, players: pub.players.filter((p) => p.id !== a.id) } };
    }

    case 'settings': {
      if (!isHost(a.by) || pub.phase !== 'lobby') return s;
      const rounds = Math.min(3, Math.max(1, Math.round(a.settings.rounds)));
      return { ...s, pub: { ...pub, settings: { rounds, oneStroke: !!a.settings.oneStroke } } };
    }

    case 'start': {
      if (!isHost(a.by) || (pub.phase !== 'lobby' && pub.phase !== 'result')) return s;
      if (pub.players.length < MIN_PLAYERS) return s;
      if (!pub.players.some((p) => p.id === a.spyId)) return s;
      const ids = new Set(pub.players.map((p) => p.id));
      const order = a.order.filter((id) => ids.has(id));
      if (order.length !== pub.players.length) return s;
      return {
        spyId: a.spyId,
        word: a.word,
        votes: {},
        pub: {
          ...pub,
          phase: 'draw',
          game: pub.game + 1,
          turnOrder: order,
          turn: 0,
          strokes: [],
          voted: [],
          votes: null,
          spyId: null,
          word: null,
        },
      };
    }

    case 'stroke': {
      if (currentDrawer(pub) !== a.by || a.pts.length < 2) return s;
      const me = pub.players.find((p) => p.id === a.by)!;
      const next = { ...s, pub: { ...pub, strokes: [...pub.strokes, { playerId: a.by, color: me.color, pts: a.pts }] } };
      return pub.settings.oneStroke ? reduce(next, { type: 'endTurn', by: a.by }) : next;
    }

    case 'undo': {
      // 只能撤销自己这回合刚画的、且必须是最后一笔
      const last = pub.strokes[pub.strokes.length - 1];
      if (currentDrawer(pub) !== a.by || !last || last.playerId !== a.by) return s;
      return { ...s, pub: { ...pub, strokes: pub.strokes.slice(0, -1) } };
    }

    case 'endTurn': {
      // 当前画手自己结束，或房主替掉线的人跳过
      if (currentDrawer(pub) !== a.by && !isHost(a.by)) return s;
      const turn = pub.turn + 1;
      if (turn >= totalTurns(pub)) return { ...s, pub: { ...pub, turn, phase: 'vote' } };
      return { ...s, pub: { ...pub, turn } };
    }

    case 'vote': {
      if (pub.phase !== 'vote' || a.by === a.target) return s;
      const ids = pub.players.map((p) => p.id);
      if (!ids.includes(a.by) || !ids.includes(a.target)) return s;
      const votes = { ...s.votes, [a.by]: a.target };
      const next = { ...s, votes, pub: { ...pub, voted: Object.keys(votes) } };
      return Object.keys(votes).length >= pub.players.length ? toResult(next) : next;
    }

    case 'reveal': {
      // 房主提前揭晓（有人掉线投不了票时用）
      if (!isHost(a.by) || pub.phase !== 'vote') return s;
      return toResult(s);
    }

    case 'toLobby': {
      if (!isHost(a.by)) return s;
      return {
        ...s,
        spyId: null,
        word: null,
        votes: {},
        pub: { ...pub, phase: 'lobby', turnOrder: [], turn: 0, strokes: [], voted: [], votes: null, spyId: null, word: null },
      };
    }
  }
}

/** 洗牌（Fisher–Yates） */
export function shuffle<T>(arr: T[], rand = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 房间码：4 位，去掉 0/O/1/I 这类容易看错的字符 */
export function roomCode(rand = Math.random): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => chars[Math.floor(rand() * chars.length)]).join('');
}

/** 把一笔的点压缩：保留 3 位小数，并丢掉和上一个点几乎重合的点 */
export function compactPoints(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const x = Math.round(pts[i] * 1000) / 1000;
    const y = Math.round(pts[i + 1] * 1000) / 1000;
    const n = out.length;
    if (n >= 2 && Math.abs(out[n - 2] - x) < 0.002 && Math.abs(out[n - 1] - y) < 0.002) continue;
    out.push(x, y);
  }
  // 单击也算一个点：复制一份成两点，画出一个圆点
  if (out.length === 2) out.push(out[0], out[1]);
  return out;
}
