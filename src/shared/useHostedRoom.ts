import { useCallback, useEffect, useRef, useState } from 'react';
import { joinRoom, openRoom, roomCode, type ClientLink, type HostLink, type ServerMsg } from './peerRoom';

/**
 * 联机房间的通用 React hook（房主跑 reducer、广播公开状态、私发秘密；玩家收状态、发动作）。
 * 游戏只需提供：初始状态、reducer、怎么从状态里算出「谁该收到什么秘密」。
 */

export type Status = 'connecting' | 'ok' | 'reconnecting' | 'closed' | 'failed' | 'rejected';

/** 房主私有状态必须带 pub（公开部分），pub 里必须有 phase 和 players */
export interface HostShape<Pub> {
  pub: Pub;
}
export interface PubShape {
  phase: string;
  players: { id: string }[];
}

export interface GameDef<H extends HostShape<Pub>, Pub extends PubShape, P, A> {
  prefix: string;
  create: (hostId: string, hostName: string) => H;
  reduce: (s: H, a: A) => H;
  joinAction: (id: string, name: string) => A;
  leaveAction: (id: string) => A;
  /** 当前每个人该拿到的秘密（key 用来区分是哪一轮的秘密；没有秘密返回 null） */
  secrets: (s: H) => { key: number; data: Record<string, P> } | null;
}

export interface HostedRoom<Pub, P, A> {
  code: string;
  me: string;
  isHost: boolean;
  status: Status;
  pub: Pub | null;
  secret: { key: number; data: P } | null;
  live: Record<string, number[]>;
  /** 发动作（by 字段自动填成自己） */
  act: (a: A) => void;
  /** 只有房主能用：拿当前房主状态，生成带随机内容的动作（发词、抽题） */
  hostState: () => unknown;
  sendLive: (pts: number[]) => void;
  leave: () => void;
}

export function useHostedRoom<H extends HostShape<Pub>, Pub extends PubShape, P, A extends { type: string }>(
  def: GameDef<H, Pub, P, A>,
  opts: { mode: 'host' | 'join'; code: string | null; me: string; name: string },
): HostedRoom<Pub, P, A> {
  const { mode, me, name } = opts;
  const [code, setCode] = useState(opts.code ?? '');
  const [status, setStatus] = useState<Status>('connecting');
  const [pub, setPub] = useState<Pub | null>(null);
  const [secret, setSecret] = useState<{ key: number; data: P } | null>(null);
  const [live, setLive] = useState<Record<string, number[]>>({});

  const host = useRef<H | null>(null);
  const hostLink = useRef<HostLink<Pub, P> | null>(null);
  const clientLink = useRef<ClientLink<A> | null>(null);
  const closed = useRef(false);
  const lastSecretKey = useRef<number | null>(null);

  const setLiveFor = (id: string, pts: number[]) =>
    setLive((prev) => {
      const next = { ...prev };
      if (pts.length) next[id] = pts;
      else delete next[id];
      return next;
    });

  // ---------- 房主 ----------
  const sendSecretTo = useCallback(
    (s: H, playerId: string) => {
      const sec = def.secrets(s);
      if (!sec || !(playerId in sec.data)) return;
      const msg: ServerMsg<Pub, P> = { type: 'secret', key: sec.key, data: sec.data[playerId] };
      if (playerId === me) setSecret({ key: sec.key, data: sec.data[playerId] });
      else hostLink.current?.sendTo(playerId, msg);
    },
    [def, me],
  );

  const hostDispatch = useCallback(
    (a: A) => {
      const prev = host.current;
      if (!prev) return;
      const next = def.reduce(prev, a);
      if (next === prev) return;
      host.current = next;
      setPub(next.pub);
      hostLink.current?.broadcast({ type: 'state', state: next.pub });
      const sec = def.secrets(next);
      if (sec && sec.key !== lastSecretKey.current) {
        lastSecretKey.current = sec.key;
        for (const p of next.pub.players) sendSecretTo(next, p.id);
      }
      if ((next.pub as { turn?: number }).turn !== (prev.pub as { turn?: number }).turn || next.pub.phase !== prev.pub.phase) {
        setLive({});
      }
    },
    [def, sendSecretTo],
  );

  useEffect(() => {
    closed.current = false;
    if (mode !== 'host') return;
    let cancelled = false;
    (async () => {
      // 房间码偶尔会撞上别人正在用的，换一个重试
      for (let attempt = 0; attempt < 5 && !cancelled; attempt++) {
        const c = opts.code && attempt === 0 ? opts.code : roomCode();
        try {
          const link = await openRoom<Pub, P, A>(def.prefix, c, {
            onHello: (pid, pname) => {
              const before = host.current!;
              hostDispatch(def.joinAction(pid, pname));
              const after = host.current!;
              if (!after.pub.players.some((p) => p.id === pid)) {
                link.sendTo(pid, { type: 'rejected', reason: before.pub.phase === 'lobby' ? 'full' : 'started' });
                return;
              }
              link.sendTo(pid, { type: 'state', state: after.pub });
              // 重连：补发他当前的秘密
              sendSecretTo(after, pid);
            },
            onAction: (_pid, a) => hostDispatch(a),
            onLive: (pid, pts) => {
              link.broadcast({ type: 'live', playerId: pid, pts }, pid);
              setLiveFor(pid, pts);
            },
            onLeave: (pid) => hostDispatch(def.leaveAction(pid)),
          });
          if (cancelled) {
            link.close();
            return;
          }
          hostLink.current = link;
          host.current = def.create(me, name);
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

    const onMsg = (msg: ServerMsg<Pub, P>) => {
      if (msg.type === 'state') {
        setPub((prev) => {
          const pt = (prev as { turn?: number } | null)?.turn;
          const nt = (msg.state as { turn?: number }).turn;
          if (prev && (pt !== nt || prev.phase !== msg.state.phase)) setLive({});
          return msg.state;
        });
      } else if (msg.type === 'secret') setSecret({ key: msg.key, data: msg.data });
      else if (msg.type === 'live') setLiveFor(msg.playerId, msg.pts);
      else if (msg.type === 'rejected') {
        closed.current = true;
        setStatus('rejected');
        clientLink.current?.close();
      }
    };

    const connect = async () => {
      try {
        const link = await joinRoom<Pub, P, A>(def.prefix, opts.code!, { id: me, name }, onMsg, () => {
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
        if (!cancelled) retry();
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
    (a: A) => {
      const full = ('by' in (a as object) || !['join', 'leave'].includes(a.type) ? { ...a, by: me } : a) as A;
      if (mode === 'host') hostDispatch(full);
      else clientLink.current?.send({ type: 'action', action: full });
    },
    [mode, me, hostDispatch],
  );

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

  return {
    code,
    me,
    isHost: mode === 'host',
    status,
    pub,
    secret,
    live,
    act,
    hostState: () => host.current,
    sendLive,
    leave,
  };
}
