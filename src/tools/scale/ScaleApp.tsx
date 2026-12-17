import { useEffect, useState } from 'react';
import { useI18n } from '../../shared/i18n';
import { useDialogs } from '../../shared/Dialogs';
import { copyText } from '../../shared/clipboard';
import { recentNames, rememberNames } from '../../shared/namePool';
import { myClientId } from '../../shared/peerRoom';
import { useHostedRoom, type GameDef, type HostedRoom } from '../../shared/useHostedRoom';
import { navigate } from '../../router';
import type { ToolProps } from '../registry';
import { Dial } from './Dial';
import { SCALES } from './scales';
import {
  MIN_PLAYERS,
  createHost,
  currentCuer,
  drawCard,
  guessersOf,
  reduce,
  shuffle,
  totalTurns,
  type Action,
  type Card,
  type HostState,
  type Player,
  type PublicState,
} from './scaleLogic';

const NAME_KEY = 'juhub.sketch.name'; // 联机游戏共用同一个名字

const SCALE_GAME: GameDef<HostState, PublicState, Card, Action> = {
  prefix: 'juhub-scale-',
  create: createHost,
  reduce,
  joinAction: (id, name) => ({ type: 'join', id, name }),
  leaveAction: (id) => ({ type: 'leave', id }),
  // 只有出题人拿到卡；key 带上 game / turn / 换卡次数，换卡也会重发
  secrets: (s) => {
    const cuer = currentCuer(s.pub);
    if (!cuer || !s.card || s.pub.phase === 'lobby' || s.pub.phase === 'final') return null;
    return { key: s.pub.game * 100000 + s.pub.turn * 1000 + s.card.scale * 101 + s.card.target, data: { [cuer]: s.card } };
  },
};

type Room = HostedRoom<PublicState, Card, Action>;

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? recentNames()[0] ?? '';
  } catch {
    return '';
  }
}

/**
 * 刻度默契：各用各的手机。每轮一人当出题人，私下看到一张刻度卡和隐藏位置，
 * 打一句提示；其他人在自己手机上拖滑块猜，越近分越高。
 */
export default function ScaleApp({ subpath }: ToolProps) {
  const { t } = useI18n();
  const [seg, codeFromLink] = subpath.split('/');
  const [name, setName] = useState(savedName);
  const [codeInput, setCodeInput] = useState((seg === 'join' && codeFromLink) || '');
  const [session, setSession] = useState<{ mode: 'host' | 'join'; code: string | null; name: string } | null>(null);

  if (session) return <RoomView {...session} onExit={() => { setSession(null); navigate('/scale'); }} />;

  const go = (mode: 'host' | 'join') => {
    const n = name.trim();
    if (!n) return;
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* ignore */
    }
    rememberNames([n]);
    setSession({ mode, code: mode === 'join' ? codeInput : null, name: n });
  };
  const joining = seg === 'join' && !!codeFromLink;

  return (
    <div className="page">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate('/')} aria-label="back">
          ‹
        </button>
        <h1>{t.toolScale}</h1>
        <span className="nav-spacer" />
      </header>
      <p className="ballot-hint">{t.scaleIntro}</p>

      <div className="card">
        <span className="field-label">{t.sketchYourName}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={12} placeholder={t.teamsNamePh} />
      </div>
      <div className="card">
        <span className="field-label">{t.sketchRoomCode}</span>
        <div className="member-add">
          <input
            className="sketch-code-input"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
            placeholder="ABCD"
            autoCapitalize="characters"
          />
          <button className="btn primary" disabled={!name.trim() || codeInput.length !== 4} onClick={() => go('join')}>
            {t.sketchJoin}
          </button>
        </div>
      </div>
      {!joining && (
        <>
          <div className="sketch-or">{t.sketchOr}</div>
          <button className="btn primary block" disabled={!name.trim()} onClick={() => go('host')}>
            {t.scaleCreate}
          </button>
        </>
      )}
      <p className="ballot-hint sketch-rules">{t.scaleRules}</p>
    </div>
  );
}

function RoomView({ mode, code, name, onExit }: { mode: 'host' | 'join'; code: string | null; name: string; onExit: () => void }) {
  const { t } = useI18n();
  const { confirmDialog } = useDialogs();
  const [me] = useState(myClientId);
  const room = useHostedRoom(SCALE_GAME, { mode, code, me, name });

  const exit = async () => {
    if (room.pub && room.status === 'ok' && !(await confirmDialog(room.isHost ? t.sketchHostLeaveConfirm : t.sketchLeaveConfirm))) return;
    room.leave();
    onExit();
  };

  const header = (
    <header className="nav">
      <button className="icon-btn" onClick={exit} aria-label="back">
        ‹
      </button>
      <h1>{t.toolScale}</h1>
      <span className="sketch-code-badge">{room.code}</span>
    </header>
  );

  if ((room.status !== 'ok' && room.status !== 'reconnecting') || !room.pub) {
    const text =
      room.status === 'connecting' || room.status === 'ok'
        ? t.sketchConnecting
        : room.status === 'rejected'
          ? t.sketchRejected
          : room.status === 'closed'
            ? t.sketchClosed
            : mode === 'host'
              ? t.sketchHostFailed
              : t.sketchJoinFailed;
    return (
      <div className="page">
        {header}
        <div className="card game-card">
          <div className="game-predicate">{text}</div>
        </div>
        {room.status !== 'connecting' && room.status !== 'ok' && (
          <button className="btn block" onClick={onExit}>
            {t.sketchBack}
          </button>
        )}
      </div>
    );
  }

  const pub = room.pub;
  return (
    <div className="page sketch-page">
      {header}
      {room.status === 'reconnecting' && <div className="sketch-banner warn">{t.sketchReconnecting}</div>}
      {pub.phase === 'lobby' && <Lobby room={room} pub={pub} />}
      {pub.phase !== 'lobby' && pub.phase !== 'final' && <Turn room={room} pub={pub} />}
      {pub.phase === 'final' && <Final room={room} pub={pub} />}
    </div>
  );
}

// ---------------- 小部件 ----------------
function PlayerName({ p, me }: { p: Player; me: string }) {
  const { t } = useI18n();
  return (
    <span className={`sketch-pname ${p.online ? '' : 'offline'}`}>
      <span className="sketch-dot" style={{ background: p.color }} />
      {p.name}
      {p.id === me && <span className="hue-tag">{t.sketchMe}</span>}
      {!p.online && <span className="sketch-offline">{t.sketchOffline}</span>}
    </span>
  );
}

function useEnds(scale: number | null): [string, string] {
  const { lang } = useI18n();
  if (scale == null) return ['', ''];
  const s = SCALES[scale % SCALES.length];
  return lang === 'zh' ? s.zh : s.en;
}

/** 房主 / 出题人发起「下一张卡」类动作时，在这里抽卡 */
function newCard(avoid?: number): Card {
  return drawCard(SCALES.length, avoid);
}

function startGame(room: Room, pub: PublicState) {
  room.act({ type: 'start', by: room.me, order: shuffle(pub.players.map((p) => p.id)), card: newCard() });
}

function Scoreboard({ pub, me, delta }: { pub: PublicState; me: string; delta?: Record<string, number> | null }) {
  const ranked = [...pub.players].filter((p) => p.id in pub.scores).sort((a, b) => (pub.scores[b.id] ?? 0) - (pub.scores[a.id] ?? 0));
  return (
    <div className="card">
      {ranked.map((p) => (
        <div key={p.id} className="tally-row">
          <PlayerName p={p} me={me} />
          <span className="tally-count">
            {delta && <span className="hue-delta">+{delta[p.id] ?? 0}</span>} {pub.scores[p.id] ?? 0}
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------------- 大厅 ----------------
function Lobby({ room, pub }: { room: Room; pub: PublicState }) {
  const { t } = useI18n();
  const { toast } = useDialogs();
  const link = `${location.origin}${location.pathname}#/scale/join/${room.code}`;

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: t.toolScale, text: t.scaleShareText(room.code), url: link });
        return;
      } catch {
        /* 取消了，退回复制 */
      }
    }
    if (await copyText(link)) toast(t.sketchCopied);
  };

  return (
    <>
      <div className="card sketch-room-card">
        <div className="game-kicker">{t.sketchRoomCode}</div>
        <div className="sketch-room-code">{room.code}</div>
        <button className="btn block" onClick={share}>
          {t.sketchInvite}
        </button>
      </div>

      <h2 className="section-title">{t.sketchPlayers(pub.players.length)}</h2>
      <div className="card">
        {pub.players.map((p) => (
          <div key={p.id} className="tally-row">
            <PlayerName p={p} me={room.me} />
            {p.id === pub.hostId ? (
              <span className="tally-count">{t.sketchHost}</span>
            ) : (
              room.isHost && (
                <button className="chip-x" aria-label={`kick ${p.name}`} onClick={() => room.act({ type: 'kick', by: room.me, id: p.id })}>
                  ✕
                </button>
              )
            )}
          </div>
        ))}
      </div>

      {room.isHost ? (
        <>
          <h2 className="section-title">{t.hueSettings}</h2>
          <div className="card">
            <span className="field-label">{t.scaleRoundsEach}</span>
            <div className="hue-seg">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  className={`btn grow ${pub.settings.rounds === n ? 'primary' : ''}`}
                  onClick={() => room.act({ type: 'settings', by: room.me, settings: { rounds: n } })}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <button className="btn primary block" disabled={pub.players.length < MIN_PLAYERS} onClick={() => startGame(room, pub)}>
            {pub.players.length < MIN_PLAYERS ? t.sketchNeedMore(MIN_PLAYERS) : t.scaleStart}
          </button>
        </>
      ) : (
        <p className="ballot-hint">{t.sketchWaitHost}</p>
      )}
    </>
  );
}

// ---------------- 一轮：出题 / 猜 / 揭晓 ----------------
function Turn({ room, pub }: { room: Room; pub: PublicState }) {
  const { t } = useI18n();
  const cuerId = currentCuer(pub)!;
  const cuer = pub.players.find((p) => p.id === cuerId)!;
  const iCue = cuerId === room.me;
  const n = pub.order.length;
  const myCard = iCue && room.secret ? room.secret.data : null;

  return (
    <>
      <div className="sketch-turn" style={{ borderColor: cuer.color }}>
        <span className="sketch-dot" style={{ background: cuer.color }} />
        <span>{iCue ? t.scaleYouCue : t.scaleCuerIs(cuer.name)}</span>
        <span className="sketch-turn-count">
          {pub.turn + 1}/{totalTurns(pub)}
          {pub.settings.rounds > 1 && ` · ${t.sketchLap(Math.floor(pub.turn / n) + 1, pub.settings.rounds)}`}
        </span>
      </div>

      {pub.phase === 'clue' && (iCue ? <CluePick room={room} card={myCard} /> : <WaitClue name={cuer.name} />)}
      {pub.phase === 'guess' && <Guess room={room} pub={pub} iCue={iCue} card={myCard} />}
      {pub.phase === 'reveal' && <Reveal room={room} pub={pub} iCue={iCue} />}
    </>
  );
}

function WaitClue({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <div className="card game-card">
      <div className="game-kicker">{t.scaleThinking(name)}</div>
      <div className="scale-dots">• • •</div>
    </div>
  );
}

function CluePick({ room, card }: { room: Room; card: Card | null }) {
  const { t } = useI18n();
  const [clue, setClue] = useState('');
  const [left, right] = useEnds(card?.scale ?? null);
  if (!card) return <WaitClue name="…" />;

  return (
    <>
      <p className="ballot-hint">{t.scaleCueHint}</p>
      <div className="card">
        <Dial left={left} right={right} target={card.target} />
      </div>
      <button className="btn block" onClick={() => room.act({ type: 'redraw', by: room.me, card: newCard(card.scale) })}>
        {t.scaleRedraw}
      </button>
      <div className="card scale-clue-card">
        <span className="field-label">{t.scaleClueLabel}</span>
        <input
          value={clue}
          onChange={(e) => setClue(e.target.value)}
          maxLength={40}
          placeholder={t.scaleCluePh}
          onKeyDown={(e) => e.key === 'Enter' && clue.trim() && room.act({ type: 'clue', by: room.me, text: clue })}
        />
      </div>
      <button className="btn primary block" disabled={!clue.trim()} onClick={() => room.act({ type: 'clue', by: room.me, text: clue })}>
        {t.scaleSendClue}
      </button>
    </>
  );
}

function ClueBanner({ pub }: { pub: PublicState }) {
  const { t } = useI18n();
  return (
    <div className="card game-card scale-clue-show">
      <div className="game-kicker">{t.scaleClueIs}</div>
      <div className="game-predicate">「{pub.clue}」</div>
    </div>
  );
}

function Guess({ room, pub, iCue, card }: { room: Room; pub: PublicState; iCue: boolean; card: Card | null }) {
  const { t } = useI18n();
  const [left, right] = useEnds(pub.scale);
  const [val, setVal] = useState(50);
  const guessers = guessersOf(pub);
  const iGuess = guessers.includes(room.me);
  const submitted = pub.guessed.includes(room.me);

  // 换到新的一轮时重置滑块
  useEffect(() => setVal(50), [pub.turn]);

  return (
    <>
      <ClueBanner pub={pub} />
      <div className="card">
        {iCue ? (
          <Dial left={left} right={right} target={card?.target ?? null} />
        ) : (
          <Dial left={left} right={right} value={val} onChange={iGuess && !submitted ? setVal : undefined} />
        )}
      </div>

      {iGuess && !submitted && (
        <button className="btn primary block" onClick={() => room.act({ type: 'guess', by: room.me, value: val })}>
          {t.scaleSubmit}
        </button>
      )}
      {iGuess && submitted && (
        <button className="btn block" onClick={() => room.act({ type: 'guess', by: room.me, value: val })}>
          {t.scaleResubmit}
        </button>
      )}

      <h2 className="section-title">{t.scaleSubmitted(pub.guessed.length, guessers.length)}</h2>
      <div className="card scale-who">
        {guessers.map((id) => {
          const p = pub.players.find((x) => x.id === id)!;
          return (
            <span key={id} className={`scale-who-item ${pub.guessed.includes(id) ? 'done' : ''}`}>
              <PlayerName p={p} me={room.me} />
              {pub.guessed.includes(id) ? ' ✓' : ' …'}
            </span>
          );
        })}
      </div>

      {(room.isHost || iCue) && (
        <button className="btn block sketch-skip" onClick={() => room.act({ type: 'reveal', by: room.me })}>
          {t.scaleRevealNow}
        </button>
      )}
    </>
  );
}

function Reveal({ room, pub, iCue }: { room: Room; pub: PublicState; iCue: boolean }) {
  const { t } = useI18n();
  const [left, right] = useEnds(pub.scale);
  const markers = Object.entries(pub.guesses ?? {}).map(([id, value]) => {
    const p = pub.players.find((x) => x.id === id)!;
    return { id, value, color: p.color, label: p.name };
  });
  const last = pub.turn + 1 >= totalTurns(pub);

  return (
    <>
      <ClueBanner pub={pub} />
      <div className="card">
        <Dial left={left} right={right} target={pub.target} markers={markers} />
      </div>
      <p className="ballot-hint">{t.scaleScoring}</p>
      <Scoreboard pub={pub} me={room.me} delta={pub.lastRound} />
      {room.isHost || iCue ? (
        <button className="btn primary block" onClick={() => room.act({ type: 'next', by: room.me, card: newCard(pub.scale ?? undefined) })}>
          {last ? t.hueSeeFinal : t.hueNextTurn}
        </button>
      ) : (
        <p className="ballot-hint">{t.scaleWaitNext}</p>
      )}
    </>
  );
}

function Final({ room, pub }: { room: Room; pub: PublicState }) {
  const { t } = useI18n();
  const ranked = [...pub.players].filter((p) => p.id in pub.scores).sort((a, b) => (pub.scores[b.id] ?? 0) - (pub.scores[a.id] ?? 0));
  return (
    <>
      <div className="card game-card">
        <div className="game-kicker">{t.scaleWinner}</div>
        <div className="game-predicate">🏆 {ranked[0]?.name}</div>
      </div>
      <Scoreboard pub={pub} me={room.me} />
      {room.isHost ? (
        <div className="bottom-actions">
          <button className="btn primary grow" disabled={pub.players.filter((p) => p.online).length < MIN_PLAYERS} onClick={() => startGame(room, pub)}>
            {t.sketchNext}
          </button>
          <button className="btn grow" onClick={() => room.act({ type: 'toLobby', by: room.me })}>
            {t.sketchToLobby}
          </button>
        </div>
      ) : (
        <p className="ballot-hint">{t.sketchWaitNext}</p>
      )}
    </>
  );
}
