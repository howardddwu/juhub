/**
 * 色感默契：纯逻辑（无 React），方便单测。
 * 色板是自己生成的 25 列 × 20 行 HSL 网格（竖长，适合手机竖屏）：前 24 列 = 色相环一圈（每列 15°），
 * 最后 1 列是黑白灰；行 = 从很浅到很深，中间行最鲜艳。
 */

export const HUE_COLS = 24;
export const COLS = HUE_COLS + 1; // +1 灰阶列
export const ROWS = 20;
export const ROW_LABELS = 'ABCDEFGHIJKLMNOPQRST'.split('');

export interface Cell {
  r: number;
  c: number;
}

export function sameCell(a: Cell, b: Cell): boolean {
  return a.r === b.r && a.c === b.c;
}

/** 坐标标签：'C7' */
export function cellLabel({ r, c }: Cell): string {
  return `${ROW_LABELS[r]}${c + 1}`;
}

const isGray = (c: number) => c === HUE_COLS;

export function lightnessAt({ r, c }: Cell): number {
  // 灰阶列从近白到近黑拉满；彩色列 93% → 15%
  return isGray(c) ? 97 - (r * 92) / (ROWS - 1) : 93 - (r * 78) / (ROWS - 1);
}

export function colorAt(cell: Cell): string {
  const light = lightnessAt(cell).toFixed(1);
  if (isGray(cell.c)) return `hsl(0 0% ${light}%)`;
  const hue = cell.c * (360 / HUE_COLS);
  // 中间行饱和度最高，两头（很浅 / 很深）略收，避免浅色发荧光、深色糊成一片
  const sat = 92 - Math.abs(cell.r - (ROWS - 1) / 2) * 4;
  return `hsl(${hue} ${sat.toFixed(0)}% ${light}%)`;
}

/** 在这个格子上写字该用深色还是浅色 */
export function inkOn(cell: Cell): string {
  return lightnessAt(cell) > 55 ? '#1f2937' : '#ffffff';
}

/** 两格之间的「环」距离：同格 0，紧邻一圈 1，再外一圈 2 */
export function ringDistance(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c));
}

/** 猜色者单个标记得分：命中 3 / 紧邻 2 / 外一圈 1 */
export function guessPoints(target: Cell, guess: Cell): number {
  const d = ringDistance(target, guess);
  return d === 0 ? 3 : d === 1 ? 2 : d === 2 ? 1 : 0;
}

/** 出题人得分：目标 3×3 范围内每有一个标记得 1 分 */
export function cuerPoints(target: Cell, guesses: Cell[]): number {
  return guesses.filter((g) => ringDistance(target, g) <= 1).length;
}

export interface Marker {
  player: string;
  cell: Cell;
}

/** 一轮结算：每个人这轮拿多少分（出题人 + 所有猜色者） */
export function scoreRound(cuer: string, target: Cell, markers: Marker[]): Record<string, number> {
  const out: Record<string, number> = { [cuer]: cuerPoints(target, markers.map((m) => m.cell)) };
  for (const m of markers) out[m.player] = (out[m.player] ?? 0) + guessPoints(target, m.cell);
  return out;
}

/** 随机抽 n 张不重复的目标色卡 */
export function drawTargets(n = 4, rand: () => number = Math.random): Cell[] {
  const picked: Cell[] = [];
  while (picked.length < n) {
    const cell = { r: Math.floor(rand() * ROWS), c: Math.floor(rand() * COLS) };
    if (!picked.some((p) => sameCell(p, cell))) picked.push(cell);
  }
  return picked;
}
