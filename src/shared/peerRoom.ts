import type Peer from 'peerjs';
import type { DataConnection, PeerOptions } from 'peerjs';

/**
 * 多手机联机的通用传输层：房主手机开一个 PeerJS 节点（id = 前缀 + 房间码），其他人直接连过去。
 * 信令用 PeerJS 公共服务器，数据走 WebRTC 直连 —— JuHub 不需要自己的后端。
 * 每个联机游戏自己定义「公开状态 S / 私发内容 P / 动作 A」，这里只负责收发。
 * 测试时可用 VITE_PEER_HOST / VITE_PEER_PORT / VITE_PEER_PATH / VITE_PEER_SECURE 指向本地信令服务器。
 */

/** 房主 → 玩家 */
export type ServerMsg<S, P> =
  | { type: 'state'; state: S }
  | { type: 'secret'; key: number; data: P }
  | { type: 'live'; playerId: string; pts: number[] }
  | { type: 'rejected'; reason: 'started' | 'full' };

/** 玩家 → 房主 */
export type ClientMsg<A> =
  | { type: 'hello'; id: string; name: string }
  | { type: 'action'; action: A }
  | { type: 'live'; pts: number[] };

function peerOptions(): PeerOptions {
  const env = import.meta.env;
  if (!env.VITE_PEER_HOST) return { debug: 0 };
  return {
    host: env.VITE_PEER_HOST,
    port: Number(env.VITE_PEER_PORT ?? 443),
    path: env.VITE_PEER_PATH ?? '/',
    secure: env.VITE_PEER_SECURE !== 'false',
    debug: 0,
  };
}

async function newPeer(id?: string): Promise<Peer> {
  const { default: PeerCtor } = await import('peerjs');
  const peer = id ? new PeerCtor(id, peerOptions()) : new PeerCtor(peerOptions());
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 15000);
    peer.once('open', () => {
      clearTimeout(timer);
      resolve();
    });
    peer.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
  return peer;
}

/** 动作里的身份字段一律以连接身份为准，防止冒充别人 */
function stampIdentity<A>(action: A, playerId: string): A {
  const a = { ...(action as object) } as Record<string, unknown>;
  if ('by' in a) a.by = playerId;
  if (a.type === 'join' || a.type === 'leave') a.id = playerId;
  return a as A;
}

export interface HostLink<S, P> {
  sendTo: (playerId: string, msg: ServerMsg<S, P>) => void;
  broadcast: (msg: ServerMsg<S, P>, exceptPlayerId?: string) => void;
  close: () => void;
}

/** 房主开房；房间码被占用时报错（type = 'unavailable-id'），调用方换一个码重试 */
export async function openRoom<S, P, A>(
  prefix: string,
  code: string,
  handlers: {
    onHello: (playerId: string, name: string) => void;
    onAction: (playerId: string, action: A) => void;
    onLive?: (playerId: string, pts: number[]) => void;
    onLeave: (playerId: string) => void;
  },
): Promise<HostLink<S, P>> {
  const peer = await newPeer(prefix + code);
  const conns = new Map<string, DataConnection>(); // playerId → 连接

  peer.on('connection', (conn) => {
    let playerId: string | null = null;
    conn.on('data', (raw) => {
      const msg = raw as ClientMsg<A>;
      if (msg.type === 'hello') {
        playerId = msg.id;
        const old = conns.get(playerId);
        if (old && old !== conn) old.close();
        conns.set(playerId, conn);
        handlers.onHello(playerId, msg.name);
      } else if (playerId && msg.type === 'action') {
        handlers.onAction(playerId, stampIdentity(msg.action, playerId));
      } else if (playerId && msg.type === 'live') {
        handlers.onLive?.(playerId, msg.pts);
      }
    });
    conn.on('close', () => {
      if (playerId && conns.get(playerId) === conn) {
        conns.delete(playerId);
        handlers.onLeave(playerId);
      }
    });
  });

  // 和信令服务器断了（比如手机锁屏后回来）就重连，已有的直连不受影响
  peer.on('disconnected', () => {
    if (!peer.destroyed) peer.reconnect();
  });

  const send = (conn: DataConnection | undefined, msg: ServerMsg<S, P>) => {
    if (conn?.open) conn.send(msg);
  };

  return {
    sendTo: (id, msg) => send(conns.get(id), msg),
    broadcast: (msg, except) => {
      for (const [id, c] of conns) if (id !== except) send(c, msg);
    },
    close: () => peer.destroy(),
  };
}

export interface ClientLink<A> {
  send: (msg: ClientMsg<A>) => void;
  close: () => void;
}

/** 玩家加入房间；连上后自动发 hello。断线时 onClose 通知调用方，由调用方决定是否重连 */
export async function joinRoom<S, P, A>(
  prefix: string,
  code: string,
  me: { id: string; name: string },
  onMsg: (msg: ServerMsg<S, P>) => void,
  onClose: () => void,
): Promise<ClientLink<A>> {
  const peer = await newPeer();
  const conn = peer.connect(prefix + code, { reliable: true });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 12000);
    conn.once('open', () => {
      clearTimeout(timer);
      resolve();
    });
    peer.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
  conn.on('data', (raw) => onMsg(raw as ServerMsg<S, P>));
  conn.on('close', onClose);
  peer.on('disconnected', () => {
    if (!peer.destroyed) peer.reconnect();
  });
  conn.send({ type: 'hello', id: me.id, name: me.name } satisfies ClientMsg<A>);
  return {
    send: (msg) => {
      if (conn.open) conn.send(msg);
    },
    close: () => peer.destroy(),
  };
}

/** 本机玩家 id：存 localStorage，刷新后重连还是同一个人（所有联机游戏共用） */
export function myClientId(): string {
  const KEY = 'juhub.sketch.clientId';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
}

/** 房间码：4 位，去掉 0/O/1/I 这类容易看错的字符 */
export function roomCode(rand = Math.random): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => chars[Math.floor(rand() * chars.length)]).join('');
}
