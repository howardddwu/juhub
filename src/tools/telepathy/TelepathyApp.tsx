import { useI18n } from '../../shared/i18n';
import { navigate } from '../../router';
import type { ToolProps } from '../registry';
import { DeckCard } from './DeckCard';
import { fillDeck } from './fill-deck';
import { assocDeck } from './assoc-deck';
import { actionDeck } from './action-deck';

const MODES = [
  {
    id: 'fill',
    icon: '🧩',
    title: (t: ReturnType<typeof useI18n>['t']) => t.telepathyFill,
    desc: (t: ReturnType<typeof useI18n>['t']) => t.telepathyFillDesc,
  },
  {
    id: 'assoc',
    icon: '💭',
    title: (t: ReturnType<typeof useI18n>['t']) => t.telepathyAssoc,
    desc: (t: ReturnType<typeof useI18n>['t']) => t.telepathyAssocDesc,
  },
  {
    id: 'action',
    icon: '🎭',
    title: (t: ReturnType<typeof useI18n>['t']) => t.telepathyAction,
    desc: (t: ReturnType<typeof useI18n>['t']) => t.telepathyActionDesc,
  },
];

/** 心有灵犀容器：落地页选玩法（补词语 / 词语联想 / 动作模拟）+ 按子路由分发到对应出题卡。不判定、不计分，双方公开手机自己对答案。 */
export default function TelepathyApp({ subpath }: ToolProps) {
  const { t } = useI18n();
  const [mode] = subpath.split('/');

  if (mode === 'fill') {
    return (
      <DeckCard
        backPath="/telepathy"
        title={t.telepathyFill}
        kicker={t.telepathyFillKicker}
        items={fillDeck.map((d) => ({
          main: `${d.prefix}＿＿`,
          hints: d.hints.map((h) => d.prefix + h),
        }))}
      />
    );
  }
  if (mode === 'assoc') {
    return (
      <DeckCard
        backPath="/telepathy"
        title={t.telepathyAssoc}
        kicker={t.telepathyAssocKicker}
        items={assocDeck.map((d) => ({ main: d.word, hints: d.hints, speakText: `说到${d.word}，我会想到——` }))}
      />
    );
  }
  if (mode === 'action') {
    return (
      <DeckCard
        backPath="/telepathy"
        title={t.telepathyAction}
        kicker={t.telepathyActionKicker}
        items={actionDeck.map((a) => ({ main: a }))}
      />
    );
  }

  return (
    <div className="page">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate('/')} aria-label="back">
          ‹
        </button>
        <h1>{t.toolTelepathy}</h1>
        <span className="nav-spacer" />
      </header>

      <p className="ballot-hint">{t.telepathyIntro}</p>

      {MODES.map((m) => (
        <button key={m.id} className="card tool-card" onClick={() => navigate(`/telepathy/${m.id}`)}>
          <span className="tool-card-icon">{m.icon}</span>
          <span className="tool-card-main">
            <span className="tool-card-title">{m.title(t)}</span>
            <span className="tool-card-desc">{m.desc(t)}</span>
          </span>
          <span className="tool-card-arrow">›</span>
        </button>
      ))}
    </div>
  );
}
