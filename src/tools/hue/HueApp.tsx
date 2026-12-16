import { useState } from 'react';
import { useI18n } from '../../shared/i18n';
import { useDialogs } from '../../shared/Dialogs';
import { rememberNames } from '../../shared/namePool';
import { Avatar } from '../../shared/Avatar';
import { navigate } from '../../router';
import type { ToolProps } from '../registry';
import { PlayerInput } from '../drink/PlayerInput';
import { QuickGame } from './HueQuick';
import { HueBoard, SizePicker } from './HueBoard';
import { cellLabel, colorAt, drawTargets, inkOn, sameCell, scoreRound, type Cell, type Marker } from './hueLogic';
import { SIZES, loadSizeId, saveSizeId, type SizeId } from './hueLogic';

type Phase = 'setup' | 'handoff' | 'pick' | 'guess' | 'between' | 'reveal' | 'final';

/**
 * 色感默契：传手机猜颜色。
 * 出题人私下从 4 张色卡里选一个 → 说一个词 → 其他人依次在色板上落子 →
 * （可选）出题人再说一个词，大家倒序再落一子 → 揭晓，按离目标的远近计分。
 */
function FullGame() {
  const { t } = useI18n();
  const { toast } = useDialogs();
  const [players, setPlayers] = useState<string[]>([]);
  const [roundsEach, setRoundsEach] = useState(1);
  const [twoClues, setTwoClues] = useState(true);
  const [sizeId, setSizeId] = useState<SizeId>(loadSizeId);
  const board = SIZES[sizeId];

  const [phase, setPhase] = useState<Phase>('setup');
  const [turn, setTurn] = useState(0); // 第几轮（全局）
  const [cards, setCards] = useState<Cell[]>([]);
  const [target, setTarget] = useState<Cell | null>(null);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [clueNo, setClueNo] = useState<1 | 2>(1);
  const [guessIdx, setGuessIdx] = useState(0);
  const [selected, setSelected] = useState<Cell | null>(null);
  const [peek, setPeek] = useState(false);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [lastRound, setLastRound] = useState<Record<string, number>>({});

  const totalTurns = players.length * roundsEach;
  const cuer = players[turn % Math.max(players.length, 1)];
  const guessers = players.filter((p) => p !== cuer);
  const order = clueNo === 1 ? guessers : [...guessers].reverse();
  const currentGuesser = order[guessIdx];

  const beginTurn = (n: number) => {
    setTurn(n);
    setCards(drawTargets(board, 4));
    setTarget(null);
    setMarkers([]);
    setClueNo(1);
    setGuessIdx(0);
    setSelected(null);
    setPhase('handoff');
  };

  const startGame = () => {
    if (players.length < 2) {
      toast(t.hueNeedTwo);
      return;
    }
    rememberNames(players);
    setTotals(Object.fromEntries(players.map((p) => [p, 0])));
    beginTurn(0);
  };

  const confirmGuess = () => {
    if (!selected) return;
    if (markers.some((m) => sameCell(m.cell, selected))) {
      toast(t.hueTaken);
      return;
    }
    const next = [...markers, { player: currentGuesser, cell: selected }];
    setMarkers(next);
    setSelected(null);
    if (guessIdx + 1 < order.length) {
      setGuessIdx(guessIdx + 1);
    } else if (clueNo === 1 && twoClues) {
      setPhase('between');
    } else {
      reveal(next);
    }
  };

  const reveal = (ms: Marker[]) => {
    const s = scoreRound(cuer, target!, ms);
    setLastRound(s);
    setTotals((prev) => {
      const out = { ...prev };
      for (const [p, v] of Object.entries(s)) out[p] = (out[p] ?? 0) + v;
      return out;
    });
    setPhase('reveal');
  };

  const nav = (title: string, onBack: () => void) => (
    <header className="nav">
      <button className="icon-btn" onClick={onBack} aria-label="back">
        ‹
      </button>
      <h1>{title}</h1>
      <span className="nav-spacer" />
    </header>
  );

  const ranking = [...players].sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0));
  const scoreList = (extra?: Record<string, number>) => (
    <div className="card">
      {ranking.map((p) => (
        <div key={p} className="tally-row">
          <span className="tally-name">
            <Avatar name={p} size={24} />
            {p}
            {p === cuer && phase === 'reveal' && <span className="hue-tag">{t.hueCuerTag}</span>}
          </span>
          <span className="tally-count">
            {extra && <span className="hue-delta">+{extra[p] ?? 0}</span>} {totals[p] ?? 0}
          </span>
        </div>
      ))}
    </div>
  );

  // ---- 传给出题人 ----
  if (phase === 'handoff') {
    return (
      <div className="vote-pass hue-pass">
        <div className="vote-pass-progress">{t.hueTurnOf(turn + 1, totalTurns)}</div>
        <div>{t.huePassToCuer}</div>
        <div className="vote-pass-name">{cuer}</div>
        <div className="king-hide">{t.hueCuerPrivate}</div>
        <button className="btn vote-pass-btn" onClick={() => setPhase('pick')}>
          {t.hueShowCards}
        </button>
      </div>
    );
  }

  // ---- 出题人选色 ----
  if (phase === 'pick') {
    return (
      <div className="page">
        {nav(t.toolHue, () => setPhase('handoff'))}
        <p className="ballot-hint">{t.huePickHint}</p>
        <div className="hue-cards">
          {cards.map((c) => (
            <button
              key={cellLabel(c)}
              className={`hue-card ${target && sameCell(target, c) ? 'chosen' : ''}`}
              style={{ background: colorAt(c, board), color: inkOn(c, board) }}
              onClick={() => setTarget(c)}
            >
              {cellLabel(c)}
            </button>
          ))}
        </div>
        <button className="btn block" onClick={() => { setCards(drawTargets(board, 4)); setTarget(null); }}>
          {t.hueRedraw}
        </button>
        {target && <p className="ballot-hint">{t.hueGiveClue1}</p>}
        <button className="btn primary block" disabled={!target} onClick={() => setPhase('guess')}>
          {t.hueStartGuess}
        </button>
      </div>
    );
  }

  // ---- 第一 / 第二个提示之间 ----
  if (phase === 'between') {
    return (
      <div className="page">
        {nav(t.toolHue, () => {})}
        <div className="card game-card">
          <div className="game-kicker">{cuer}</div>
          <div className="game-predicate">{t.hueGiveClue2}</div>
        </div>
        <HueBoard board={board} markers={markers} />
        <PeekButton />
        <div className="bottom-actions">
          <button className="btn primary grow" onClick={() => { setClueNo(2); setGuessIdx(0); setPhase('guess'); }}>
            {t.hueSecondRound}
          </button>
          <button className="btn grow" onClick={() => reveal(markers)}>
            {t.hueRevealNow}
          </button>
        </div>
      </div>
    );
  }

  // ---- 猜色：依次落子 ----
  if (phase === 'guess') {
    return (
      <div className="page hue-page">
        {nav(t.toolHue, () => {})}
        <div className="hue-banner">
          <span className="game-kicker">{t.hueClueN(clueNo)} · {guessIdx + 1}/{order.length}</span>
          <span className="hue-banner-name">
            <Avatar name={currentGuesser} size={26} /> {t.hueYourTurn(currentGuesser)}
          </span>
        </div>
        <HueBoard board={board} markers={markers} selected={selected} onPick={setSelected} />
        <div className="hue-confirm">
          <span
            className="hue-preview"
            style={selected ? { background: colorAt(selected, board), color: inkOn(selected, board) } : undefined}
          >
            {selected ? cellLabel(selected) : t.hueTapCell}
          </span>
          <button className="btn primary grow" disabled={!selected} onClick={confirmGuess}>
            {t.hueConfirm}
          </button>
        </div>
        <PeekButton />
      </div>
    );
  }

  // ---- 揭晓 ----
  if (phase === 'reveal') {
    const last = turn + 1 >= totalTurns;
    return (
      <div className="page hue-page">
        {nav(t.toolHue, () => {})}
        <div className="hue-banner">
          <span className="hue-preview" style={{ background: colorAt(target!, board), color: inkOn(target!, board) }}>
            {cellLabel(target!)}
          </span>
          <span className="game-kicker">{t.hueAnswerIs(cuer)}</span>
        </div>
        <HueBoard board={board} markers={markers} target={target} />
        <p className="ballot-hint">{t.hueScoringRule}</p>
        {scoreList(lastRound)}
        <button className="btn primary block" onClick={() => (last ? setPhase('final') : beginTurn(turn + 1))}>
          {last ? t.hueSeeFinal : t.hueNextTurn}
        </button>
      </div>
    );
  }

  // ---- 最终排名 ----
  if (phase === 'final') {
    return (
      <div className="page">
        {nav(t.toolHue, () => setPhase('setup'))}
        <div className="card game-card">
          <div className="game-kicker">{t.hueWinner}</div>
          <div className="game-predicate">🏆 {ranking[0]}</div>
        </div>
        {scoreList()}
        <div className="bottom-actions">
          <button className="btn primary grow" onClick={startGame}>
            {t.hueRestart}
          </button>
          <button className="btn grow" onClick={() => setPhase('setup')}>
            {t.undercoverBackSetup}
          </button>
        </div>
      </div>
    );
  }

  // ---- 设置 ----
  return (
    <div className="page">
      {nav(t.hueFull, () => navigate('/hue'))}
      <p className="ballot-hint">{t.hueIntro}</p>

      <h2 className="section-title">{t.teamsPeople(players.length)}</h2>
      <PlayerInput players={players} setPlayers={setPlayers} />

      <h2 className="section-title">{t.hueSettings}</h2>
      <div className="card">
        <span className="field-label">{t.hueBoardSize}</span>
        <SizePicker value={sizeId} onChange={(id) => { setSizeId(id); saveSizeId(id); }} />
        <span className="field-label">{t.hueRoundsEach}</span>
        <div className="hue-seg">
          {[1, 2, 3].map((n) => (
            <button key={n} className={`btn grow ${roundsEach === n ? 'primary' : ''}`} onClick={() => setRoundsEach(n)}>
              {n}
            </button>
          ))}
        </div>
        <label className="anon-row hue-toggle">
          <input type="checkbox" checked={twoClues} onChange={(e) => setTwoClues(e.target.checked)} />
          {t.hueTwoClues}
        </label>
      </div>

      <button className="btn primary block" onClick={startGame} disabled={players.length < 2}>
        {t.hueStart}
      </button>
    </div>
  );

  /** 出题人按住偷看目标色（松手即隐藏），用来决定第二个提示 */
  function PeekButton() {
    return (
      <>
        <button
          className="btn block hue-peek"
          onPointerDown={() => setPeek(true)}
          onPointerUp={() => setPeek(false)}
          onPointerLeave={() => setPeek(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {t.huePeek(cuer)}
        </button>
        {peek && target && (
          <div className="hue-peek-overlay" style={{ background: colorAt(target, board), color: inkOn(target, board) }}>
            {cellLabel(target)}
          </div>
        )}
      </>
    );
  }
}

/** 入口：选完整版（录人计分）或简易版（随机出题，自己玩） */
export default function HueApp({ subpath }: ToolProps) {
  const { t } = useI18n();
  const [mode] = subpath.split('/');
  if (mode === 'full') return <FullGame />;
  if (mode === 'quick') return <QuickGame />;

  const modes = [
    { id: 'quick', icon: '⚡', title: t.hueQuick, desc: t.hueQuickDesc },
    { id: 'full', icon: '🏆', title: t.hueFull, desc: t.hueFullDesc },
  ];
  return (
    <div className="page">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate('/')} aria-label="back">
          ‹
        </button>
        <h1>{t.toolHue}</h1>
        <span className="nav-spacer" />
      </header>
      <p className="ballot-hint">{t.hueIntro}</p>
      {modes.map((m) => (
        <button key={m.id} className="card tool-card" onClick={() => navigate(`/hue/${m.id}`)}>
          <span className="tool-card-icon">{m.icon}</span>
          <span className="tool-card-main">
            <span className="tool-card-title">{m.title}</span>
            <span className="tool-card-desc">{m.desc}</span>
          </span>
          <span className="tool-card-arrow">›</span>
        </button>
      ))}
    </div>
  );
}
