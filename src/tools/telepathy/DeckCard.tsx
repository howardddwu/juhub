import { useState } from 'react';
import { navigate } from '../../router';
import { useI18n } from '../../shared/i18n';
import { getSavedTtsOpts, speak, stopSpeaking, ttsSupported } from '../../shared/tts';

export interface DeckItem {
  main: string;
  hints?: string[];
  /** 有值时卡片上会出现「🔊 播放」按钮，朗读这句话（不一定等于 main，方便拼成完整句子念出来） */
  speakText?: string;
}

interface DeckCardProps {
  backPath: string;
  title: string;
  kicker: string;
  items: DeckItem[];
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 心有灵犀通用出题卡：洗牌 → 依次显示提示（可选语音朗读）→ 下一题 / 换一批 / 可选参考答案。不判定、不计分，玩法全靠玩家自己碰。 */
export function DeckCard({ backPath, title, kicker, items }: DeckCardProps) {
  const { t } = useI18n();
  const [deck, setDeck] = useState(() => shuffle(items));
  const [idx, setIdx] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [playing, setPlaying] = useState(false);

  const next = () => {
    stopSpeaking();
    setPlaying(false);
    setShowHint(false);
    setIdx((i) => (i + 1) % deck.length);
  };

  const reshuffle = () => {
    stopSpeaking();
    setPlaying(false);
    setShowHint(false);
    setDeck(shuffle(items));
    setIdx(0);
  };

  const current = deck[idx];

  const play = () => {
    if (!current.speakText) return;
    setPlaying(true);
    speak(current.speakText, getSavedTtsOpts(), () => setPlaying(false));
  };

  return (
    <div className="page">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate(backPath)} aria-label="back">
          ‹
        </button>
        <h1>{title}</h1>
        <span className="nav-spacer" />
      </header>

      <div className="card game-card">
        <div className="game-kicker">{kicker}</div>
        <div className="game-predicate">{current.main}</div>
      </div>

      {current.speakText && ttsSupported() && (
        <button className="btn block" onClick={play}>
          {playing ? t.telepathyPlaying : t.telepathyPlay}
        </button>
      )}

      {current.hints && current.hints.length > 0 && (
        <div className="telepathy-hint-wrap">
          <button className="btn block" onClick={() => setShowHint((s) => !s)}>
            {showHint ? t.telepathyHideHint : t.telepathyShowHint}
          </button>
          {showHint && <div className="telepathy-hint-list">{current.hints.join(' ／ ')}</div>}
        </div>
      )}

      <div className="bottom-actions">
        <button className="btn grow" onClick={next}>
          {t.telepathyNext}
        </button>
        <button className="btn grow" onClick={reshuffle}>
          {t.telepathyShuffle}
        </button>
      </div>
    </div>
  );
}
