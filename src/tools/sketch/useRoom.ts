import { useCallback, useEffect, useRef, useState } from 'react';
import { WORDS } from './words';
import { joinRoom, openRoom, type ClientLink, type HostLink, type ServerMsg } from './net';
import { createHost, reduce, roomCode, shuffle, type Action, type HostState, type PublicState } from './sketchLogic';

export type Status = 'connecting' | 'ok' | 'reconnecting' | 'closed' | 'failed' | 'rejected';

/** 不带 by 的动作：UI 只管描述「做什么」，身份由本机 / 连接补上 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type MyAction = DistributiveOmit<Exclude<Action, { type: 'join' } | { type: 'leave' }>, 'by'>;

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

/**
 * 房间 hook：房主模式（code 为 null 时新开房）或加入模式。
 * 房主手机上跑 reducer，状态变了就广播；词只私发给各自。
 */
export function useRoom(opts: { mode: 'host' | 'join'; code: string | null; me: string; name: string; lang: 'zh' | 'en' }): Room {
  const { mode, me, name, lang } = opts;
  const [code, setCode] = useState(opts.code ?? '');
  const [status, setStatus] = useState<Status>('connecting');
  const [pub, setPub] = useState<PublicState | null>(null);
  const [secret, setSecret] = useState<{ game: number; word: string | null } | null>(null);
  const [live, setLive] = useState<Record<string, number[]>>({});

  const host = useRef<HostState | null>(null);
  const hostLink = useRef<HostLink | null>(null);
  const clientLink = useRef<ClientLink | null>(null);
  const closed = useRef(false);

  const setLiveFor = (id: string, pts: number[]) =>
    setLive((prev) => {
      const next = { ...prev };
      if (pts.length) next[id] = pts;
      else delete next[id];
      return next;
    });

  // ---------- 房主 ----------
  const sendSecrets = useCallback((s: HostState) => {
    const link = hostLink.current;
    if (!s.word) return;
    for (const p of s.pub.players) {
      const msg: ServerMsg = { type: 'secret', game: s.pub.game, word: p.id === s.spyId ? null : s.word };
      if (p.id === me) setSecret({ game: msg.game, word: msg.word });
      else link?.sendTo(p.id, msg);
    }
  }, [me]);

  const hostDispatch = useCallback((a: Action) => {
    const prev = host.current;
    if (!prev) return;
    const next = reduce(prev, a);
    if (next === prev) return;
    host.current = next;
    setPub(next.pub);
    hostLink.current?.broadcast({ type: 'state', state: next.pub });
    if (next.pub.game !== prev.pub.game) sendSecrets(next);
    // 换人画了，清掉残留的实时笔画
    if (next.pub.turn !== prev.pub.turn || next.pub.phase !== prev.pub.phase) setLive({});
  }, [sendSecrets]);

  useEffect(() => {
    closed.current = false;
    if (mode !== 'host') return;
    let cancelled = false;
    (async () => {
      // 房间码偶尔会撞上别人正在用的，换一个重试
      for (let attempt = 0; attempt < 5 && !cancelled; attempt++) {
        const c = opts.code && attempt === 0 ? opts.code : roomCode();
        try {
          const link = await openRoom(c, {
            onHello: (pid, pname) => {
              const before = host.current!;
              hostDispatch({ type: 'join', id: pid, name: pname });
              const after = host.current!;
              const known = after.pub.players.some((p) => p.id === pid);
              if (!known) {
                link.sendTo(pid, { type: 'rejected', reason: before.pub.phase === 'lobby' ? 'full' : 'started' });
                return;
              }
              link.sendTo(pid, { type: 'state', state: after.pub });
              // 游戏中重连：补发他的词
              if (after.word && after.pub.phase !== 'lobby') {
                link.sendTo(pid, { type: 'secret', game: after.pub.game, word: pid === after.spyId ? null : after.word });
              }
            },
            onAction: (_pid, a) => hostDispatch(a),
            onLive: (pid, pts) => {
              link.broadcast({ type: 'live', playerId: pid, pts }, pid);
              setLiveFor(pid, pts);
            },
            onLeave: (pid) => hostDispatch({ type: 'leave', id: pid }),
          });
          if (cancelled) {
            link.close();
            return;
          }
          hostLink.current = link;
          host.current = createHost(me, name);
          setCode(c);
          setPub(host.current.pub);
          setStatus('ok');
          return;
        } catch (e) {
          if ((e as { type?: string }).type !== 'unavailable-id') break;
        }
      }
      if (!cancelled) setStatus('failed');
    })();
    return () => {
      cancelled = true;
      closed.current = true;
      hostLink.current?.close();
      hostLink.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // ---------- 玩家 ----------
  useEffect(() => {
    if (mode !== 'join' || !opts.code) return;
    let cancelled = false;
    let retries = 0;

    const onMsg = (msg: ServerMsg) => {
      if (msg.type === 'state') {
        setPub((prev) => {
          if (prev && (prev.turn !== msg.state.turn || prev.phase !== msg.state.phase)) setLive({});
          return msg.state;
        });
      } else if (msg.type === 'secret') setSecret({ game: msg.game, word: msg.word });
      else if (msg.type === 'live') setLiveFor(msg.playerId, msg.pts);
      else if (msg.type === 'rejected') {
        closed.current = true;
        setStatus('rejected');
        clientLink.current?.close();
      }
    };

    const connect = async () => {
      try {
        const link = await joinRoom(opts.code!, { id: me, name }, onMsg, () => {
          if (cancelled || closed.current) return;
          setStatus('reconnecting');
          retry();
        });
        if (cancelled) {
          link.close();
          return;
        }
        clientLink.current = link;
        retries = 0;
        setStatus((s) => (s === 'rejected' ? s : 'ok'));
      } catch {
        if (cancelled) return;
        retry();
      }
    };

    const retry = () => {
      clientLink.current?.close();
      clientLink.current = null;
      retries++;
      // 连不上：可能房主没开房 / 房主离开了；重试几次后放弃
      if (retries > 4) {
        setStatus((s) => (s === 'ok' || s === 'reconnecting' ? 'closed' : 'failed'));
        return;
      }
      setTimeout(() => {
        if (!cancelled && !closed.current) connect();
      }, 1500 * retries);
    };

    connect();
    return () => {
      cancelled = true;
      closed.current = true;
      clientLink.current?.close();
      clientLink.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, opts.code]);

  const act = useCallback(
    (a: MyAction) => {
      const full = { ...a, by: me } as Action;
      if (mode === 'host') hostDispatch(full);
      else clientLink.current?.send({ type: 'action', action: full });
    },
    [mode, me, hostDispatch],
  );

  const startGame = useCallback(() => {
    const s = host.current;
    if (!s) return;
    const ids = s.pub.players.map((p) => p.id);
    const pair = WORDS[Math.floor(Math.random() * WORDS.length)];
    const word = lang === 'zh' ? pair[0] : pair[1];
    const spyId = ids[Math.floor(Math.random() * ids.length)];
    let order = shuffle(ids);
    // 卧底别第一个画（第一个画的人没有参考，太容易露馅）
    if (order[0] === spyId && order.length > 1) order = [...order.slice(1), order[0]];
    hostDispatch({ type: 'start', by: me, word, spyId, order });
  }, [lang, me, hostDispatch]);

  const sendLive = useCallback(
    (pts: number[]) => {
      if (mode === 'host') hostLink.current?.broadcast({ type: 'live', playerId: me, pts });
      else clientLink.current?.send({ type: 'live', pts });
    },
    [mode, me],
  );

  const leave = useCallback(() => {
    closed.current = true;
    hostLink.current?.close();
    clientLink.current?.close();
  }, []);

  const word = pub && secret && secret.game === pub.game ? secret.word : undefined;

  return { code, me, isHost: mode === 'host', status, pub, word, live, act, startGame, sendLive, leave };
}
