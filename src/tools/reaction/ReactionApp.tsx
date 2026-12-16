import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../shared/i18n';
import { navigate } from '../../router';
import type { ToolProps } from '../registry';
import {
  PLAYER_COLORS,
  SIDE_ROTATE,
  applyTap,
  colorDecoy,
  colorTarget,
  edgeSlots,
  emojiDecoy,
  pickEmoji,
  randomBetween,
  type Stage,
} from './reactionLogic';

type Mode = 'light' | 'color' | 'emoji';

/** 中央提示的四个朝向：下 / 左 / 上 / 右 */
const QUAD_ROTATIONS = [0, 90, 180, -90];

interface Stim {
  text: string;
  color?: string;
  bg?: string;
}

/**
 * 反应王：一台平板放中间，按人数在屏幕四周生成按键，大家点自己面前的键。
 * 三种模式共用一套「等待（干扰）→ 目标出现 → 抢按」流程：等待时按 = 抢跑扣分，目标出现时最先按的得分。
 */
export default function ReactionApp(_props: ToolProps) {
  const { t } = useI18n();
  const [count, setCount] = useState(4);
  const [mode, setMode] = useState<Mode>('light');
  const [goal, setGoal] = useState(5);
  const [playing, setPlaying] = useState(false);

  if (playing) {
    return <Arena count={count} mode={mode} goal={goal} onExit={() => setPlaying(false)} />;
  }

  const modes: { id: Mode; icon: string; title: string; desc: string }[] = [
    { id: 'light', icon: '🟢', title: t.reactLight, desc: t.reactLightDesc },
    { id: 'color', icon: '🎨', title: t.reactColor, desc: t.reactColorDesc },
    { id: 'emoji', icon: '🎯', title: t.reactEmoji, desc: t.reactEmojiDesc },
  ];

  return (
    <div className="page">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate('/')} aria-label="back">
          ‹
        </button>
        <h1>{t.toolReaction}</h1>
        <span className="nav-spacer" />
      </header>
      <p className="ballot-hint">{t.reactIntro}</p>

      <h2 className="section-title">{t.reactPlayers}</h2>
      <div className="card">
        <div className="react-count">
          {[2, 3, 4, 5, 6, 7, 8].map((n) => (
            <button key={n} className={`btn grow ${count === n ? 'primary' : ''}`} onClick={() => setCount(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>

      <h2 className="section-title">{t.reactMode}</h2>
      {modes.map((m) => (
        <button
          key={m.id}
          className={`card tool-card react-mode ${mode === m.id ? 'active' : ''}`}
          onClick={() => setMode(m.id)}
        >
          <span className="tool-card-icon">{m.icon}</span>
          <span className="tool-card-main">
            <span className="tool-card-title">{m.title}</span>
            <span className="tool-card-desc">{m.desc}</span>
          </span>
          <span className="tool-card-arrow">{mode === m.id ? '✓' : ''}</span>
        </button>
      ))}

      <h2 className="section-title">{t.reactGoal}</h2>
      <div className="card">
        <div className="react-count">
          {[3, 5, 10].map((n) => (
            <button key={n} className={`btn grow ${goal === n ? 'primary' : ''}`} onClick={() => setGoal(n)}>
              {t.reactPoints(n)}
            </button>
          ))}
        </div>
      </div>

      <p className="ballot-hint">{t.reactTip}</p>
      <button className="btn primary block" onClick={() => setPlaying(true)}>
        {t.reactStart}
      </button>
    </div>
  );
}

function Arena({ count, mode, goal, onExit }: { count: number; mode: Mode; goal: number; onExit: () => void }) {
  const { t, lang } = useI18n();
  const slots = edgeSlots(count);
  const [scores, setScores] = useState<number[]>(() => Array(count).fill(0));
  const [stage, setStage] = useState<Stage>('result');
  const [stim, setStim] = useState<Stim>({ text: t.reactTapToStart });
  const [flash, setFlash] = useState<{ player: number; kind: 'point' | 'foul' } | null>(null);
  const [winner, setWinner] = useState<number | null>(null);
  const [started, setStarted] = useState(false);

  // 用 ref 保存最新的阶段 / 分数，定时器和按键回调里读它，避免闭包拿到旧值
  const stageRef = useRef<Stage>('result');
  const scoresRef = useRef(scores);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const setStageBoth = (s: Stage) => {
    stageRef.current = s;
    setStage(s);
  };

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const later = (ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  };

  useEffect(() => clearTimers, []);

  const word = (ink: { word: { zh: string; en: string } }) => (lang === 'zh' ? ink.word.zh : ink.word.en);

  /** 进入等待阶段：持续出干扰项，随机一段时间后出目标 */
  const runWaiting = useCallback(
    (target: string) => {
      setStageBoth('waiting');
      const goAt = Date.now() + randomBetween(mode === 'light' ? 1500 : 2500, mode === 'light' ? 5000 : 7000);

      const showGo = () => {
        setStageBoth('go');
        if (mode === 'light') {
          setStim({ text: t.reactGo, bg: '#16a34a' });
          return; // 抢灯：一直亮到有人按
        }
        if (mode === 'color') {
          const c = colorTarget();
          setStim({ text: word(c.word), color: c.ink.hex });
        } else {
          setStim({ text: target });
        }
        // 目标只亮一小会儿，没人按就当错过，回到等待
        later(mode === 'color' ? 1300 : 1100, () => {
          if (stageRef.current === 'go') runWaiting(target);
        });
      };

      if (mode === 'light') {
        setStim({ text: t.reactWait, bg: '#7f1d1d' });
        later(goAt - Date.now(), showGo);
        return;
      }

      const tick = () => {
        if (stageRef.current !== 'waiting') return;
        if (Date.now() >= goAt) {
          showGo();
          return;
        }
        if (mode === 'color') {
          const d = colorDecoy();
          setStim({ text: word(d.word), color: d.ink.hex });
        } else {
          setStim({ text: emojiDecoy(target) });
        }
        later(mode === 'color' ? 900 : 650, tick);
      };
      tick();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, lang],
  );

  const startRound = useCallback(() => {
    clearTimers();
    setFlash(null);
    if (mode === 'emoji') {
      const target = pickEmoji();
      setStageBoth('intro');
      setStim({ text: target, color: '#facc15' });
      later(1800, () => runWaiting(target));
    } else {
      runWaiting('');
    }
  }, [mode, runWaiting]);

  const tap = (player: number) => {
    if (winner !== null) return;
    const r = applyTap(scoresRef.current, player, stageRef.current, goal);
    if (r.outcome === 'ignore') return;
    clearTimers();
    scoresRef.current = r.scores;
    setScores(r.scores);
    setFlash({ player, kind: r.outcome });
    setStageBoth('result');
    setStim({ text: r.outcome === 'point' ? '+1' : t.reactFoul, color: PLAYER_COLORS[player] });
    if (r.winner !== null) {
      later(900, () => setWinner(r.winner));
    } else {
      later(1500, startRound);
    }
  };

  const restart = () => {
    const zero = Array(count).fill(0);
    scoresRef.current = zero;
    setScores(zero);
    setWinner(null);
    startRound();
  };

  return (
    <div className="react-arena">
      {/* 中央出题区 */}
      <div
        className={`react-center ${stage === 'intro' ? 'intro' : ''}`}
        style={{ background: stim.bg }}
        onClick={() => {
          if (!started) {
            setStarted(true);
            startRound();
          }
        }}
      >
        {/* 四个方向各一份，每条边的人看到的都是正的 */}
        {QUAD_ROTATIONS.map((deg) => (
          <div key={deg} className="react-quad" style={{ transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(var(--quad-offset))` }}>
            {stage === 'intro' && <div className="react-kicker">{t.reactFind}</div>}
            <div className="react-stim" style={{ color: stim.color }}>
              {stim.text}
            </div>
          </div>
        ))}
      </div>

      {/* 四周按键 */}
      {slots.map((s, i) => (
        <button
          key={i}
          className={`react-btn ${flash?.player === i ? flash.kind : ''}`}
          style={{
            left: `calc(56px + ${s.x} * (100% - 112px))`,
            top: `calc(56px + ${s.y} * (100% - 112px))`,
            transform: `translate(-50%, -50%) rotate(${SIDE_ROTATE[s.side]}deg)`,
            background: PLAYER_COLORS[i],
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            tap(i);
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="react-btn-score">{scores[i]}</span>
          <span className="react-btn-label">P{i + 1}</span>
        </button>
      ))}

      <button className="react-exit" onClick={() => { clearTimers(); onExit(); }} aria-label="exit">
        ✕
      </button>

      {winner !== null && (
        <div className="react-win" style={{ background: PLAYER_COLORS[winner] }}>
          <div className="react-win-title">🏆 P{winner + 1}</div>
          <div>{t.reactWins}</div>
          <div className="bottom-actions">
            <button className="btn vote-pass-btn" onClick={restart}>
              {t.reactAgain}
            </button>
            <button className="btn vote-pass-btn" onClick={() => { clearTimers(); onExit(); }}>
              {t.reactBack}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
