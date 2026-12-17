import { describe, expect, it } from 'vitest';
import { createHost, cuerPoints, currentCuer, drawCard, guessPoints, reduce, type HostState } from './scaleLogic';

const card = (scale: number, target: number) => ({ scale, target });

function lobby(): HostState {
  let s = createHost('h', '房主');
  s = reduce(s, { type: 'join', id: 'a', name: 'A' });
  s = reduce(s, { type: 'join', id: 'b', name: 'B' });
  return s;
}

function started(rounds = 1): HostState {
  let s = reduce(lobby(), { type: 'settings', by: 'h', settings: { rounds } });
  return reduce(s, { type: 'start', by: 'h', order: ['a', 'b', 'h'], card: card(3, 50) });
}

describe('计分', () => {
  it('离得越近分越高', () => {
    expect(guessPoints(50, 50)).toBe(5);
    expect(guessPoints(50, 53)).toBe(5);
    expect(guessPoints(50, 42)).toBe(3);
    expect(guessPoints(50, 64)).toBe(1);
    expect(guessPoints(50, 65)).toBe(0);
  });

  it('出题人拿猜的人的平均分', () => {
    expect(cuerPoints(50, [50, 60])).toBe(3); // (5+1)/2
    expect(cuerPoints(50, [])).toBe(0);
  });
});

describe('一轮流程', () => {
  it('出题前别人看不到刻度和目标；只有出题人能换卡、给提示', () => {
    let s = started();
    expect(currentCuer(s.pub)).toBe('a');
    expect(s.pub.scale).toBeNull();
    expect(s.pub.target).toBeNull();
    expect(reduce(s, { type: 'clue', by: 'b', text: '火锅' }).pub.phase).toBe('clue');
    s = reduce(s, { type: 'redraw', by: 'a', card: card(7, 80) });
    s = reduce(s, { type: 'clue', by: 'a', text: '  火锅  ' });
    expect(s.pub.phase).toBe('guess');
    expect(s.pub.scale).toBe(7);
    expect(s.pub.clue).toBe('火锅');
    expect(s.pub.target).toBeNull();
  });

  it('出题人不能猜；猜的值夹到 0~100；都交了自动揭晓并计分', () => {
    let s = reduce(started(), { type: 'clue', by: 'a', text: 'x' });
    expect(reduce(s, { type: 'guess', by: 'a', value: 50 }).pub.guessed).toEqual([]);
    s = reduce(s, { type: 'guess', by: 'b', value: 52 });
    expect(s.pub.guesses).toBeNull();
    s = reduce(s, { type: 'guess', by: 'h', value: 140 });
    expect(s.pub.phase).toBe('reveal');
    expect(s.pub.guesses).toEqual({ b: 52, h: 100 });
    expect(s.pub.target).toBe(50);
    expect(s.pub.lastRound).toEqual({ b: 5, h: 0, a: 3 });
    expect(s.pub.scores).toEqual({ a: 3, b: 5, h: 0 });
  });

  it('可以改猜（覆盖），掉线的人不等', () => {
    let s = reduce(started(), { type: 'clue', by: 'a', text: 'x' });
    s = reduce(s, { type: 'leave', id: 'h' });
    s = reduce(s, { type: 'guess', by: 'b', value: 10 });
    expect(s.pub.phase).toBe('reveal');
  });

  it('房主或出题人可以提前揭晓', () => {
    let s = reduce(started(), { type: 'clue', by: 'a', text: 'x' });
    expect(reduce(s, { type: 'reveal', by: 'b' }).pub.phase).toBe('guess');
    s = reduce(s, { type: 'reveal', by: 'a' });
    expect(s.pub.phase).toBe('reveal');
    expect(s.pub.lastRound).toEqual({ a: 0 });
  });

  it('轮完所有人进入总排名；再来一局分数清零', () => {
    let s = started(1);
    for (const cuer of ['a', 'b', 'h']) {
      s = reduce(s, { type: 'clue', by: cuer, text: 'x' });
      s = reduce(s, { type: 'reveal', by: 'h' });
      s = reduce(s, { type: 'next', by: 'h', card: card(1, 20) });
    }
    expect(s.pub.phase).toBe('final');
    s = reduce(s, { type: 'start', by: 'h', order: ['h', 'a', 'b'], card: card(2, 30) });
    expect(s.pub.phase).toBe('clue');
    expect(s.pub.scores).toEqual({ h: 0, a: 0, b: 0 });
    expect(s.pub.game).toBe(2);
  });
});

describe('抽卡', () => {
  it('目标在 5~95，换卡不会抽到同一张', () => {
    for (let i = 0; i < 100; i++) {
      const c = drawCard(10, 4);
      expect(c.target).toBeGreaterThanOrEqual(5);
      expect(c.target).toBeLessThanOrEqual(95);
      expect(c.scale).not.toBe(4);
    }
  });
});
