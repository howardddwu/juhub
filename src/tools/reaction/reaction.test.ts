import { describe, expect, it } from 'vitest';
import { applyTap, colorDecoy, colorTarget, edgeSlots, emojiDecoy } from './reactionLogic';

describe('按键布局', () => {
  it('2 人：一上一下，正对面', () => {
    const s = edgeSlots(2);
    expect(s.map((x) => x.side)).toEqual(['bottom', 'top']);
    expect(s[0].x).toBeCloseTo(0.5);
    expect(s[1].x).toBeCloseTo(0.5);
  });

  it('4 人：四条边各一个', () => {
    expect(edgeSlots(4).map((x) => x.side)).toEqual(['bottom', 'left', 'top', 'right']);
  });

  it('8 人：每条边两个，左右对称', () => {
    const s = edgeSlots(8);
    expect(s.map((x) => x.side)).toEqual(['bottom', 'bottom', 'left', 'left', 'top', 'top', 'right', 'right']);
    expect(s[0].x).toBeCloseTo(0.75);
    expect(s[1].x).toBeCloseTo(0.25);
    expect(s).toHaveLength(8);
    for (const slot of s) {
      const f = slot.side === 'bottom' || slot.side === 'top' ? slot.x : slot.y;
      expect(f).toBeGreaterThanOrEqual(0.15);
      expect(f).toBeLessThanOrEqual(0.85);
    }
  });
});

describe('计分', () => {
  it('目标出现时按得分，先到目标分获胜', () => {
    const r = applyTap([2, 0], 0, 'go', 3);
    expect(r).toEqual({ scores: [3, 0], outcome: 'point', winner: 0 });
  });

  it('抢跑扣分，最低到 0', () => {
    expect(applyTap([1, 0], 1, 'waiting', 5).scores).toEqual([1, 0]);
    expect(applyTap([1, 0], 0, 'waiting', 5)).toEqual({ scores: [0, 0], outcome: 'foul', winner: null });
  });

  it('揭晓 / 开场时按不算', () => {
    expect(applyTap([1, 1], 0, 'result', 5).outcome).toBe('ignore');
  });
});

describe('出题', () => {
  it('颜色陷阱：干扰项字色和字义一定不同，目标一定相同', () => {
    for (let i = 0; i < 50; i++) {
      const d = colorDecoy();
      expect(d.ink).not.toBe(d.word);
      const t = colorTarget();
      expect(t.ink).toBe(t.word);
    }
  });

  it('找目标：干扰 emoji 不会是目标', () => {
    for (let i = 0; i < 50; i++) expect(emojiDecoy('🍉')).not.toBe('🍉');
  });
});
