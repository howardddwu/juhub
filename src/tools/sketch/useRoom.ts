import { useCallback } from 'react';
import { WORDS } from './words';
import { useHostedRoom, type GameDef, type Status } from '../../shared/useHostedRoom';
import { createHost, reduce, shuffle, type Action, type HostState, type PublicState } from './sketchLogic';

export type { Status };

/** 不带 by 的动作：UI 只管描述「做什么」，身份由本机 / 连接补上 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type MyAction = DistributiveOmit<Exclude<Action, { type: 'join' } | { type: 'leave' }>, 'by'>;

const SKETCH: GameDef<HostState, PublicState, string | null, Action> = {
  prefix: 'juhub-sketch-',
  create: createHost,
  reduce,
  joinAction: (id, name) => ({ type: 'join', id, name }),
  leaveAction: (id) => ({ type: 'leave', id }),
  // 每局给每人私发词，卧底拿到 null
  secrets: (s) =>
    s.word && s.pub.phase !== 'lobby'
      ? { key: s.pub.game, data: Object.fromEntries(s.pub.players.map((p) => [p.id, p.id === s.spyId ? null : s.word])) }
      : null,
};

export interface Room {
  code: string;
  me: string;
  isHost: boolean;
  status: Status;
  pub: PublicState | null;
  /** 本局我的词；卧底为 null；还没发词为 undefined */
  word: string | null | undefined;
  live: Record<string, number[]>;
  act: (a: MyAction) => void;
  /** 房主开下一局：随机选词、选卧底、打乱顺序 */
  startGame: () => void;
  sendLive: (pts: number[]) => void;
  leave: () => void;
}

export function useRoom(opts: { mode: 'host' | 'join'; code: string | null; me: string; name: string; lang: 'zh' | 'en' }): Room {
  const room = useHostedRoom(SKETCH, opts);
  const { lang, me } = opts;

  const startGame = useCallback(() => {
    const s = room.hostState() as HostState | null;
    if (!s) return;
    const ids = s.pub.players.map((p) => p.id);
    const pair = WORDS[Math.floor(Math.random() * WORDS.length)];
    const word = lang === 'zh' ? pair[0] : pair[1];
    const spyId = ids[Math.floor(Math.random() * ids.length)];
    let order = shuffle(ids);
    // 卧底别第一个画（第一个画的人没有参考，太容易露馅）
    if (order[0] === spyId && order.length > 1) order = [...order.slice(1), order[0]];
    room.act({ type: 'start', by: me, word, spyId, order });
  }, [room, lang, me]);

  const pub = room.pub;
  const word = pub && room.secret && room.secret.key === pub.game ? room.secret.data : undefined;

  return {
    code: room.code,
    me,
    isHost: room.isHost,
    status: room.status,
    pub,
    word,
    live: room.live,
    act: (a) => room.act({ ...a, by: me } as Action),
    startGame,
    sendLive: room.sendLive,
    leave: room.leave,
  };
}
