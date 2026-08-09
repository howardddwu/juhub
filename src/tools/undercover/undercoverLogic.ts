import type { ScenePair } from './scene-deck';

export type Role = 'civilian' | 'undercover';

export interface UndercoverAssignment {
  name: string;
  role: Role;
  text: string;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 卧底人数：6 人及以下 1 个，7 人及以上 2 个 */
export function undercoverCount(n: number): number {
  return n >= 7 ? 2 : 1;
}

/** 给玩家随机分配角色 + 对应段落文本（数组顺序对应 players 顺序） */
export function assignRoles(players: string[], pair: ScenePair, rng: () => number = Math.random): UndercoverAssignment[] {
  const k = undercoverCount(players.length);
  const roles: Role[] = players.map((_, i) => (i < k ? 'undercover' : 'civilian'));
  const shuffledRoles = shuffle(roles, rng);
  return players.map((name, i) => ({
    name,
    role: shuffledRoles[i],
    text: shuffledRoles[i] === 'undercover' ? pair.undercover : pair.civilian,
  }));
}

/** 随机抽一组场景对 */
export function pickScenePair(deck: ScenePair[], rng: () => number = Math.random): ScenePair {
  return deck[Math.floor(rng() * deck.length)];
}
