import { describe, expect, it } from 'vitest';
import { SIZES, cellCount, cellLabel, colorAt, cuerPoints, drawTargets, guessPoints, ringDistance, scoreRound } from './hueLogic';

describe('色感默契计分', () => {
  const target = { r: 5, c: 10 };

  it('环距离取行列差的较大值', () => {
    expect(ringDistance(target, { r: 5, c: 10 })).toBe(0);
    expect(ringDistance(target, { r: 6, c: 11 })).toBe(1);
    expect(ringDistance(target, { r: 3, c: 11 })).toBe(2);
  });

  it('猜色者：命中 3 / 紧邻 2 / 外圈 1 / 再远 0', () => {
    expect(guessPoints(target, target)).toBe(3);
    expect(guessPoints(target, { r: 4, c: 9 })).toBe(2);
    expect(guessPoints(target, { r: 7, c: 12 })).toBe(1);
    expect(guessPoints(target, { r: 8, c: 10 })).toBe(0);
  });

  it('出题人：3×3 范围内每个标记 1 分', () => {
    expect(cuerPoints(target, [target, { r: 4, c: 11 }, { r: 3, c: 10 }])).toBe(2);
  });

  it('一轮结算把同一人的两个标记加起来', () => {
    const s = scoreRound('出题', target, [
      { player: 'A', cell: { r: 4, c: 10 } },
      { player: 'B', cell: { r: 0, c: 0 } },
      { player: 'A', cell: target },
    ]);
    expect(s).toEqual({ 出题: 2, A: 5, B: 0 });
  });

  it('坐标标签', () => {
    expect(cellLabel({ r: 0, c: 0 })).toBe('A1');
    expect(cellLabel({ r: 19, c: 24 })).toBe('T25');
  });

  it('最后一列是灰阶', () => {
    expect(colorAt({ r: 0, c: 24 }, SIZES.large)).toMatch(/^hsl\(0 0% /);
  });

  it('三档大小的格子数', () => {
    expect([SIZES.small, SIZES.medium, SIZES.large].map(cellCount)).toEqual([130, 266, 500]);
  });

  it('抽的色卡落在色板范围内', () => {
    for (let i = 0; i < 50; i++) {
      const [c] = drawTargets(SIZES.small, 1);
      expect(c.r).toBeLessThan(10);
      expect(c.c).toBeLessThan(13);
    }
  });

  it('抽的色卡不重复', () => {
    const cards = drawTargets(SIZES.small, 4);
    const keys = new Set(cards.map(cellLabel));
    expect(keys.size).toBe(4);
  });
});
