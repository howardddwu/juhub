import { describe, expect, it } from 'vitest';
import { civiliansWin, compactPoints, createHost, currentDrawer, reduce, tally, type HostState } from './sketchLogic';

function lobby3(): HostState {
  let s = createHost('h', '房主');
  s = reduce(s, { type: 'join', id: 'a', name: '小A' });
  s = reduce(s, { type: 'join', id: 'b', name: '小B' });
  return s;
}

function started(oneStroke = true, rounds = 1): HostState {
  let s = lobby3();
  s = reduce(s, { type: 'settings', by: 'h', settings: { rounds, oneStroke } });
  return reduce(s, { type: 'start', by: 'h', word: '西瓜', spyId: 'b', order: ['a', 'b', 'h'] });
}

describe('大厅', () => {
  it('同名自动加后缀，刷新重连不重复加人', () => {
    let s = lobby3();
    s = reduce(s, { type: 'join', id: 'c', name: '小A' });
    expect(s.pub.players.map((p) => p.name)).toEqual(['房主', '小A', '小B', '小A2']);
    s = reduce(s, { type: 'join', id: 'a', name: '小A' });
    expect(s.pub.players).toHaveLength(4);
  });

  it('每人颜色不同', () => {
    const colors = lobby3().pub.players.map((p) => p.color);
    expect(new Set(colors).size).toBe(3);
  });

  it('只有房主能改设置、开局；少于 3 人不能开', () => {
    let s = createHost('h', '房主');
    s = reduce(s, { type: 'join', id: 'a', name: 'A' });
    expect(reduce(s, { type: 'start', by: 'h', word: 'x', spyId: 'a', order: ['h', 'a'] }).pub.phase).toBe('lobby');
    s = reduce(s, { type: 'join', id: 'b', name: 'B' });
    expect(reduce(s, { type: 'start', by: 'a', word: 'x', spyId: 'a', order: ['h', 'a', 'b'] }).pub.phase).toBe('lobby');
    expect(reduce(s, { type: 'start', by: 'h', word: 'x', spyId: 'a', order: ['h', 'a', 'b'] }).pub.phase).toBe('draw');
  });

  it('开局后新人进不来', () => {
    const s = reduce(started(), { type: 'join', id: 'z', name: '迟到' });
    expect(s.pub.players).toHaveLength(3);
  });
});

describe('画画', () => {
  it('公开状态里不含词和卧底', () => {
    const s = started();
    expect(s.pub.word).toBeNull();
    expect(s.pub.spyId).toBeNull();
    expect(s.word).toBe('西瓜');
    expect(s.spyId).toBe('b');
  });

  it('一笔模式：画一笔自动轮到下一个；不是你的回合画不了', () => {
    let s = started(true);
    expect(currentDrawer(s.pub)).toBe('a');
    s = reduce(s, { type: 'stroke', by: 'b', pts: [0, 0, 1, 1] });
    expect(s.pub.strokes).toHaveLength(0);
    s = reduce(s, { type: 'stroke', by: 'a', pts: [0, 0, 1, 1] });
    expect(s.pub.strokes).toHaveLength(1);
    expect(currentDrawer(s.pub)).toBe('b');
  });

  it('自由模式：可以多笔、撤销，点「画完了」才轮下一个', () => {
    let s = started(false);
    s = reduce(s, { type: 'stroke', by: 'a', pts: [0, 0, 1, 1] });
    s = reduce(s, { type: 'stroke', by: 'a', pts: [0, 1, 1, 0] });
    expect(currentDrawer(s.pub)).toBe('a');
    s = reduce(s, { type: 'undo', by: 'a' });
    expect(s.pub.strokes).toHaveLength(1);
    s = reduce(s, { type: 'endTurn', by: 'a' });
    expect(currentDrawer(s.pub)).toBe('b');
    // 下一个人不能撤销上一个人的笔画
    expect(reduce(s, { type: 'undo', by: 'b' }).pub.strokes).toHaveLength(1);
  });

  it('轮满所有圈进入投票', () => {
    let s = started(true, 2);
    for (const id of ['a', 'b', 'h', 'a', 'b']) s = reduce(s, { type: 'stroke', by: id, pts: [0, 0, 1, 1] });
    expect(s.pub.phase).toBe('draw');
    s = reduce(s, { type: 'stroke', by: 'h', pts: [0, 0, 1, 1] });
    expect(s.pub.phase).toBe('vote');
  });

  it('房主可以替掉线的人跳过', () => {
    const s = reduce(started(), { type: 'endTurn', by: 'h' });
    expect(currentDrawer(s.pub)).toBe('b');
  });
});

describe('投票', () => {
  function atVote() {
    let s = started(true, 1);
    for (const id of ['a', 'b', 'h']) s = reduce(s, { type: 'stroke', by: id, pts: [0, 0, 1, 1] });
    return s;
  }

  it('不能投自己；投票过程中只公开谁投了；全部投完自动揭晓', () => {
    let s = atVote();
    s = reduce(s, { type: 'vote', by: 'a', target: 'a' });
    expect(s.pub.voted).toEqual([]);
    s = reduce(s, { type: 'vote', by: 'a', target: 'b' });
    s = reduce(s, { type: 'vote', by: 'h', target: 'b' });
    expect(s.pub.voted).toEqual(['a', 'h']);
    expect(s.pub.votes).toBeNull();
    s = reduce(s, { type: 'vote', by: 'b', target: 'a' });
    expect(s.pub.phase).toBe('result');
    expect(s.pub.spyId).toBe('b');
    expect(s.pub.word).toBe('西瓜');
    expect(civiliansWin(s.pub.votes!, 'b')).toBe(true);
  });

  it('平票算卧底逃脱', () => {
    expect(tally({ a: 'b', b: 'a' }).top.sort()).toEqual(['a', 'b']);
    expect(civiliansWin({ a: 'b', b: 'a' }, 'b')).toBe(false);
  });

  it('再来一局：换词换卧底，画布清空', () => {
    let s = atVote();
    s = reduce(s, { type: 'reveal', by: 'h' });
    s = reduce(s, { type: 'start', by: 'h', word: '雨伞', spyId: 'a', order: ['h', 'a', 'b'] });
    expect(s.pub.phase).toBe('draw');
    expect(s.pub.game).toBe(2);
    expect(s.pub.strokes).toEqual([]);
    expect(s.word).toBe('雨伞');
  });
});

describe('笔画压缩', () => {
  it('去掉重合点、保留三位小数；单击变成一个点', () => {
    expect(compactPoints([0.12345, 0.5, 0.1235, 0.5001, 0.3, 0.3])).toEqual([0.123, 0.5, 0.3, 0.3]);
    expect(compactPoints([0.5, 0.5])).toEqual([0.5, 0.5, 0.5, 0.5]);
  });
});
