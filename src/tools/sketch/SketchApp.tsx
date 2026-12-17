import { useState } from 'react';
import { useI18n } from '../../shared/i18n';
import { useDialogs } from '../../shared/Dialogs';
import { copyText } from '../../shared/clipboard';
import { recentNames, rememberNames } from '../../shared/namePool';
import { navigate } from '../../router';
import type { ToolProps } from '../registry';
import { myClientId } from '../../shared/peerRoom';
import { useRoom, type Room } from './useRoom';
import { SketchCanvas } from './SketchCanvas';
import { MIN_PLAYERS, civiliansWin, currentDrawer, tally, type Player, type PublicState } from './sketchLogic';

const NAME_KEY = 'juhub.sketch.name';

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? recentNames()[0] ?? '';
  } catch {
    return '';
  }
}

/**
 * 画中有鬼：每人用自己的手机。房主开房 → 大家输房间码或点邀请链接加入 →
 * 每人私下拿到一个词（卧底是空白）→ 在同一块画布上轮流画 → 各自投票抓卧底。
 */
export default function SketchApp({ subpath }: ToolProps) {
  const { t } = useI18n();
  const [seg, codeFromLink] = subpath.split('/');
  const [name, setName] = useState(savedName);
  const [codeInput, setCodeInput] = useState((seg === 'join' && codeFromLink) || '');
  const [session, setSession] = useState<{ mode: 'host' | 'join'; code: string | null; name: string } | null>(null);

  if (session) {
    return <RoomView {...session} onExit={() => { setSession(null); navigate('/sketch'); }} />;
  }

  const go = (mode: 'host' | 'join') => {
    const n = name.trim();
    if (!n) return;
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* ignore */
    }
    rememberNames([n]);
    setSession({ mode, code: mode === 'join' ? codeInput.trim().toUpperCase() : null, name: n });
  };

  const joining = seg === 'join' && !!codeFromLink;

  return (
    <div className="page">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate('/')} aria-label="back">
          ‹
        </button>
        <h1>{t.toolSketch}</h1>
        <span className="nav-spacer" />
      </header>
      <p className="ballot-hint">{t.sketchIntro}</p>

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
            inputMode="text"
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
            {t.sketchCreate}
          </button>
        </>
      )}

      <p className="ballot-hint sketch-rules">{t.sketchRules}</p>
    </div>
  );
}

function RoomView({ mode, code, name, onExit }: { mode: 'host' | 'join'; code: string | null; name: string; onExit: () => void }) {
  const { t, lang } = useI18n();
  const { confirmDialog } = useDialogs();
  const [me] = useState(myClientId);
  const room = useRoom({ mode, code, me, name, lang });

  const exit = async () => {
    const msg = room.isHost ? t.sketchHostLeaveConfirm : t.sketchLeaveConfirm;
    if (room.pub && room.status === 'ok' && !(await confirmDialog(msg))) return;
    room.leave();
    onExit();
  };

  const header = (
    <header className="nav">
      <button className="icon-btn" onClick={exit} aria-label="back">
        ‹
      </button>
      <h1>{t.toolSketch}</h1>
      <span className="sketch-code-badge">{room.code}</span>
    </header>
  );

  if (room.status !== 'ok' && room.status !== 'reconnecting') {
    const text =
      room.status === 'connecting'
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
        {room.status !== 'connecting' && (
          <button className="btn block" onClick={onExit}>
            {t.sketchBack}
          </button>
        )}
      </div>
    );
  }

  const pub = room.pub;
  if (!pub) {
    return (
      <div className="page">
        {header}
        <div className="card game-card">
          <div className="game-predicate">{t.sketchConnecting}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="page sketch-page">
      {header}
      {room.status === 'reconnecting' && <div className="sketch-banner warn">{t.sketchReconnecting}</div>}
      {pub.phase === 'lobby' && <Lobby room={room} pub={pub} />}
      {pub.phase === 'draw' && <DrawPhase room={room} pub={pub} />}
      {pub.phase === 'vote' && <VotePhase room={room} pub={pub} />}
      {pub.phase === 'result' && <ResultPhase room={room} pub={pub} />}
    </div>
  );
}

function Dot({ p }: { p: Player }) {
  return <span className="sketch-dot" style={{ background: p.color }} />;
}

function PlayerName({ p, me }: { p: Player; me: string }) {
  const { t } = useI18n();
  return (
    <span className={`sketch-pname ${p.online ? '' : 'offline'}`}>
      <Dot p={p} />
      {p.name}
      {p.id === me && <span className="hue-tag">{t.sketchMe}</span>}
      {!p.online && <span className="sketch-offline">{t.sketchOffline}</span>}
    </span>
  );
}

// ---------------- 大厅 ----------------
function Lobby({ room, pub }: { room: Room; pub: PublicState }) {
  const { t } = useI18n();
  const { toast } = useDialogs();
  const link = `${location.origin}${location.pathname}#/sketch/join/${room.code}`;

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: t.toolSketch, text: t.sketchShareText(room.code), url: link });
        return;
      } catch {
        /* 用户取消，退回复制 */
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
                <button className="chip-x" aria-label={`kick ${p.name}`} onClick={() => room.act({ type: 'kick', id: p.id })}>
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
            <span className="field-label">{t.sketchRounds}</span>
            <div className="hue-seg">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  className={`btn grow ${pub.settings.rounds === n ? 'primary' : ''}`}
                  onClick={() => room.act({ type: 'settings', settings: { ...pub.settings, rounds: n } })}
                >
                  {n}
                </button>
              ))}
            </div>
            <span className="field-label">{t.sketchStrokeRule}</span>
            <div className="hue-seg">
              <button
                className={`btn grow ${pub.settings.oneStroke ? 'primary' : ''}`}
                onClick={() => room.act({ type: 'settings', settings: { ...pub.settings, oneStroke: true } })}
              >
                {t.sketchOneStroke}
              </button>
              <button
                className={`btn grow ${!pub.settings.oneStroke ? 'primary' : ''}`}
                onClick={() => room.act({ type: 'settings', settings: { ...pub.settings, oneStroke: false } })}
              >
                {t.sketchFreeDraw}
              </button>
            </div>
          </div>
          <button className="btn primary block" disabled={pub.players.length < MIN_PLAYERS} onClick={room.startGame}>
            {pub.players.length < MIN_PLAYERS ? t.sketchNeedMore(MIN_PLAYERS) : t.sketchStart}
          </button>
        </>
      ) : (
        <p className="ballot-hint">{t.sketchWaitHost}</p>
      )}
    </>
  );
}

// ---------------- 我的词 ----------------
function WordCard({ room }: { room: Room }) {
  const { t } = useI18n();
  const [hidden, setHidden] = useState(false);
  if (room.word === undefined) return <div className="sketch-word">{t.sketchWaitingWord}</div>;
  const spy = room.word === null;
  return (
    <button className={`sketch-word ${spy ? 'spy' : ''}`} onClick={() => setHidden((h) => !h)}>
      {hidden ? (
        <span>{t.sketchTapShow}</span>
      ) : spy ? (
        <span>
          <b>{t.sketchYouSpy}</b>
          <small>{t.sketchSpyHint}</small>
        </span>
      ) : (
        <span>
          <small>{t.sketchYourWord}</small>
          <b>{room.word}</b>
        </span>
      )}
      <span className="sketch-word-eye">{hidden ? '👁' : '🙈'}</span>
    </button>
  );
}

function liveStrokes(room: Room, pub: PublicState) {
  return Object.entries(room.live)
    .filter(([id]) => id !== room.me)
    .map(([id, pts]) => ({ color: pub.players.find((p) => p.id === id)?.color ?? '#000', pts }));
}

// ---------------- 画画 ----------------
function DrawPhase({ room, pub }: { room: Room; pub: PublicState }) {
  const { t } = useI18n();
  const drawerId = currentDrawer(pub)!;
  const drawer = pub.players.find((p) => p.id === drawerId)!;
  const me = pub.players.find((p) => p.id === room.me);
  const myTurn = drawerId === room.me;
  const n = pub.turnOrder.length;
  const lap = Math.floor(pub.turn / n) + 1;
  const myLastStroke = pub.strokes.length > 0 && pub.strokes[pub.strokes.length - 1].playerId === room.me;

  return (
    <>
      <WordCard room={room} />

      <div className={`sketch-turn ${myTurn ? 'mine' : ''}`} style={{ borderColor: drawer.color }}>
        <Dot p={drawer} />
        <span>{myTurn ? (pub.settings.oneStroke ? t.sketchYourTurnOne : t.sketchYourTurnFree) : t.sketchTurnOf(drawer.name)}</span>
        <span className="sketch-turn-count">
          {t.sketchLap(lap, pub.settings.rounds)} · {(pub.turn % n) + 1}/{n}
        </span>
      </div>

      <SketchCanvas
        strokes={pub.strokes}
        live={liveStrokes(room, pub)}
        canDraw={myTurn}
        color={me?.color ?? '#000'}
        onLive={room.sendLive}
        onStroke={(pts) => room.act({ type: 'stroke', pts })}
      />

      {myTurn && !pub.settings.oneStroke && (
        <div className="bottom-actions">
          <button className="btn grow" disabled={!myLastStroke} onClick={() => room.act({ type: 'undo' })}>
            {t.sketchUndo}
          </button>
          <button className="btn primary grow" onClick={() => room.act({ type: 'endTurn' })}>
            {t.sketchDone}
          </button>
        </div>
      )}

      {room.isHost && !myTurn && !drawer.online && (
        <button className="btn block sketch-skip" onClick={() => room.act({ type: 'endTurn' })}>
          {t.sketchSkip(drawer.name)}
        </button>
      )}

      <div className="sketch-order">
        {pub.turnOrder.map((id, i) => {
          const p = pub.players.find((x) => x.id === id)!;
          return (
            <span key={id} className={`sketch-order-item ${id === drawerId ? 'now' : ''}`}>
              {i > 0 && <span className="sketch-arrow">›</span>}
              <PlayerName p={p} me={room.me} />
            </span>
          );
        })}
      </div>

      <p className="ballot-hint">{t.sketchDrawTip}</p>
    </>
  );
}

// ---------------- 投票 ----------------
function VotePhase({ room, pub }: { room: Room; pub: PublicState }) {
  const { t } = useI18n();
  const [mine, setMine] = useState<string | null>(null);
  const iVoted = pub.voted.includes(room.me);

  return (
    <>
      <WordCard room={room} />
      <SketchCanvas strokes={pub.strokes} live={[]} canDraw={false} color="#000" />

      <h2 className="section-title">{iVoted ? t.sketchVoted(pub.voted.length, pub.players.length) : t.sketchVoteTitle}</h2>
      <div className="sketch-vote-list">
        {pub.players
          .filter((p) => p.id !== room.me)
          .map((p) => (
            <button
              key={p.id}
              className={`card sketch-vote ${mine === p.id ? 'chosen' : ''}`}
              disabled={iVoted}
              onClick={() => setMine(p.id)}
            >
              <PlayerName p={p} me={room.me} />
              {pub.voted.includes(p.id) && <span className="sketch-voted-tick">✓</span>}
            </button>
          ))}
      </div>

      {!iVoted && (
        <button className="btn primary block" disabled={!mine} onClick={() => mine && room.act({ type: 'vote', target: mine })}>
          {t.sketchVoteConfirm}
        </button>
      )}

      {room.isHost && (
        <button className="btn block sketch-skip" onClick={() => room.act({ type: 'reveal' })}>
          {t.sketchRevealNow}
        </button>
      )}
    </>
  );
}

// ---------------- 揭晓 ----------------
function ResultPhase({ room, pub }: { room: Room; pub: PublicState }) {
  const { t } = useI18n();
  const spy = pub.players.find((p) => p.id === pub.spyId);
  const votes = pub.votes ?? {};
  const { counts } = tally(votes);
  const win = pub.spyId ? civiliansWin(votes, pub.spyId) : false;
  const ranked = [...pub.players].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));

  return (
    <>
      <div className={`card game-card sketch-result ${win ? 'win' : 'lose'}`}>
        <div className="game-kicker">{win ? t.sketchCaught : t.sketchEscaped}</div>
        <div className="game-predicate">
          🕵️ {spy?.name ?? '?'}
        </div>
        <div className="sketch-result-word">
          {t.sketchTheWord} <b>{pub.word}</b>
        </div>
      </div>
      {win && <p className="ballot-hint">{t.sketchSpyGuess}</p>}

      <SketchCanvas strokes={pub.strokes} live={[]} canDraw={false} color="#000" />

      <h2 className="section-title">{t.sketchVotes}</h2>
      <div className="card">
        {ranked.map((p) => (
          <div key={p.id} className="tally-row">
            <PlayerName p={p} me={room.me} />
            <span className="tally-count">
              {p.id === pub.spyId && '🕵️ '}
              {t.sketchVoteCount(counts[p.id] ?? 0)}
            </span>
          </div>
        ))}
        {Object.entries(votes).length > 0 && (
          <div className="sketch-who-voted">
            {Object.entries(votes).map(([from, to]) => {
              const a = pub.players.find((p) => p.id === from);
              const b = pub.players.find((p) => p.id === to);
              return (
                <span key={from}>
                  {a?.name} → {b?.name}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {room.isHost ? (
        <div className="bottom-actions">
          <button className="btn primary grow" onClick={room.startGame} disabled={pub.players.filter((p) => p.online).length < MIN_PLAYERS}>
            {t.sketchNext}
          </button>
          <button className="btn grow" onClick={() => room.act({ type: 'toLobby' })}>
            {t.sketchToLobby}
          </button>
        </div>
      ) : (
        <p className="ballot-hint">{t.sketchWaitNext}</p>
      )}
    </>
  );
}

