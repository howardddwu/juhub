/** 反应王：纯逻辑（按键布局、出题、计分），方便单测 */

export type Side = 'bottom' | 'left' | 'top' | 'right';

export interface Slot {
  /** 0~1，沿宽度方向 */
  x: number;
  /** 0~1，沿高度方向 */
  y: number;
  side: Side;
}

/**
 * 按人数把按键均匀分布在屏幕四周：从底边正中开始绕一圈（周长按四条边各 1 计）。
 * 角落附近夹到 0.15~0.85，避免两个按键挤在角上。
 */
export function edgeSlots(n: number): Slot[] {
  const clamp = (f: number) => Math.min(0.85, Math.max(0.15, f));
  const step = 4 / n;
  // 8 人时每条边正好两个，从 1/4 处起步才左右对称；其余人数从底边正中起步
  const start = n >= 8 ? step / 2 : 0.5;
  return Array.from({ length: n }, (_, i) => {
    const p = (start + i * step) % 4;
    const seg = Math.floor(p);
    const f = clamp(p - seg);
    if (seg === 0) return { x: 1 - f, y: 1, side: 'bottom' as const };
    if (seg === 1) return { x: 0, y: 1 - f, side: 'left' as const };
    if (seg === 2) return { x: f, y: 0, side: 'top' as const };
    return { x: 1, y: f, side: 'right' as const };
  });
}

/** 按键朝向：让字的底边对着坐在那一侧的人 */
export const SIDE_ROTATE: Record<Side, number> = { bottom: 0, left: 90, top: 180, right: -90 };

export const PLAYER_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#ec4899', '#14b8a6'];

export type Stage = 'intro' | 'waiting' | 'go' | 'result';

export interface TapResult {
  scores: number[];
  outcome: 'point' | 'foul' | 'ignore';
  winner: number | null;
}

/** 有人按了：等待中按 = 抢跑扣 1 分（最低 0）；目标出现时按 = 得 1 分，先到 goal 分者胜 */
export function applyTap(scores: number[], player: number, stage: Stage, goal: number): TapResult {
  if (stage === 'waiting') {
    const next = scores.map((s, i) => (i === player ? Math.max(0, s - 1) : s));
    return { scores: next, outcome: 'foul', winner: null };
  }
  if (stage === 'go') {
    const next = scores.map((s, i) => (i === player ? s + 1 : s));
    return { scores: next, outcome: 'point', winner: next[player] >= goal ? player : null };
  }
  return { scores, outcome: 'ignore', winner: null };
}

export const randomBetween = (min: number, max: number, rand = Math.random) => min + rand() * (max - min);

const pick = <T,>(arr: readonly T[], rand = Math.random): T => arr[Math.floor(rand() * arr.length)];

// ---- 颜色陷阱：字义和字色一致才能按 ----
export interface Ink {
  word: { zh: string; en: string };
  hex: string;
}

export const INKS: Ink[] = [
  { word: { zh: '红', en: 'RED' }, hex: '#ef4444' },
  { word: { zh: '黄', en: 'YELLOW' }, hex: '#facc15' },
  { word: { zh: '蓝', en: 'BLUE' }, hex: '#3b82f6' },
  { word: { zh: '绿', en: 'GREEN' }, hex: '#22c55e' },
  { word: { zh: '紫', en: 'PURPLE' }, hex: '#a855f7' },
  { word: { zh: '白', en: 'WHITE' }, hex: '#f8fafc' },
];

export function colorDecoy(rand = Math.random): { word: Ink; ink: Ink } {
  const word = pick(INKS, rand);
  let ink = pick(INKS, rand);
  while (ink === word) ink = pick(INKS, rand);
  return { word, ink };
}

export function colorTarget(rand = Math.random): { word: Ink; ink: Ink } {
  const w = pick(INKS, rand);
  return { word: w, ink: w };
}

// ---- 找目标：先亮目标，然后在一堆 emoji 里等它出现 ----
export const EMOJIS = ['🍉', '🐙', '🚀', '🌵', '🎈', '🍩', '🦊', '⚽', '🍄', '🐢', '🌈', '🔔', '🧀', '🐝', '🎲', '🍋'];

export const pickEmoji = (rand = Math.random) => pick(EMOJIS, rand);

export function emojiDecoy(target: string, rand = Math.random): string {
  let e = pick(EMOJIS, rand);
  while (e === target) e = pick(EMOJIS, rand);
  return e;
}
