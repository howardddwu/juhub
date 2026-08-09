import { useEffect, useState } from 'react';
import { useI18n } from '../../shared/i18n';
import { useDialogs } from '../../shared/Dialogs';
import { rememberNames } from '../../shared/namePool';
import { navigate } from '../../router';
import type { ToolProps } from '../registry';
import { PlayerInput } from '../drink/PlayerInput';
import { getSavedTtsOpts, getZhVoices, saveTtsRate, saveTtsVoice, speak, stopSpeaking, ttsSupported } from '../../shared/tts';
import { sceneDeck } from './scene-deck';
import { assignRoles, pickScenePair, type UndercoverAssignment } from './undercoverLogic';

type Phase = 'setup' | 'deal' | 'done';

const PREVIEW_TEXT = '这是语音效果试听，戴上耳机听听看。';

/**
 * 演绎卧底：传手机给每人分配角色 + 对应段落，戴耳机私下听一遍（语音朗读，不显示文字防偷看）。
 * App 只负责发角色和播语音，猜卧底 / 投票全部现场手动进行；结束后可选公布真实角色列表。
 * 语速和语音（普通话 / 国语等，取决于设备装了哪些语音包）可在设置页调整，记在 localStorage。
 */
export default function UndercoverApp(_props: ToolProps) {
  const { t } = useI18n();
  const { toast } = useDialogs();
  const [players, setPlayers] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>('setup');
  const [assignments, setAssignments] = useState<UndercoverAssignment[]>([]);
  const [dealIdx, setDealIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);

  const saved = getSavedTtsOpts();
  const [rate, setRate] = useState(saved.rate ?? 1);
  const [voiceURI, setVoiceURI] = useState(saved.voiceURI ?? '');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  // 语音列表可能异步加载好，监听 voiceschanged；离开页面时停止朗读，避免切走了还在念
  useEffect(() => {
    if (!ttsSupported()) return;
    const load = () => setVoices(getZhVoices());
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      stopSpeaking();
    };
  }, []);

  useEffect(() => saveTtsRate(rate), [rate]);
  useEffect(() => saveTtsVoice(voiceURI), [voiceURI]);

  const speakOpts = { rate, voiceURI: voiceURI || undefined };

  const startDeal = () => {
    if (players.length < 4) {
      toast(t.undercoverNeedFour);
      return;
    }
    rememberNames(players);
    const pair = pickScenePair(sceneDeck);
    setAssignments(assignRoles(players, pair));
    setDealIdx(0);
    setRevealed(false);
    setPlaying(false);
    setShowAnswer(false);
    setPhase('deal');
  };

  const replay = () => {
    setPlaying(true);
    speak(assignments[dealIdx].text, speakOpts, () => setPlaying(false));
  };

  const preview = () => {
    speak(PREVIEW_TEXT, speakOpts);
  };

  const nextDealer = () => {
    stopSpeaking();
    setPlaying(false);
    if (dealIdx + 1 >= assignments.length) {
      setPhase('done');
    } else {
      setDealIdx(dealIdx + 1);
      setRevealed(false);
    }
  };

  // ---- 发牌：传手机逐个私下听 ----
  if (phase === 'deal') {
    const current = assignments[dealIdx];
    return (
      <div className="vote-pass">
        <div className="vote-pass-progress">
          {dealIdx + 1} / {assignments.length}
        </div>
        {revealed ? (
          <>
            {ttsSupported() ? (
              <>
                <div className="undercover-status">{playing ? t.undercoverPlaying : '🎧'}</div>
                <button className="btn vote-pass-btn" onClick={replay}>
                  {t.undercoverReplay}
                </button>
              </>
            ) : (
              <div className="undercover-text-fallback">{current.text}</div>
            )}
            <div className="king-hide">{t.undercoverHideHint}</div>
            <button className="btn vote-pass-btn" onClick={nextDealer}>
              {t.undercoverGotIt}
            </button>
          </>
        ) : (
          <>
            <div>{t.votePassTo}</div>
            <div className="vote-pass-name">{current.name}</div>
            <button
              className="btn vote-pass-btn"
              onClick={() => {
                setRevealed(true);
                if (ttsSupported()) {
                  setPlaying(true);
                  speak(current.text, speakOpts, () => setPlaying(false));
                }
              }}
            >
              {t.undercoverTapPlay}
            </button>
          </>
        )}
      </div>
    );
  }

  // ---- 都听完了：开始表演，结束后可选公布真实角色 ----
  if (phase === 'done') {
    return (
      <div className="page">
        <header className="nav">
          <button className="icon-btn" onClick={() => setPhase('setup')} aria-label="back">
            ‹
          </button>
          <h1>{t.toolUndercover}</h1>
          <span className="nav-spacer" />
        </header>

        <div className="card game-card">
          <div className="game-predicate">{t.undercoverAllDone}</div>
        </div>

        <button className="btn block" onClick={() => setShowAnswer((s) => !s)}>
          {showAnswer ? t.undercoverHideReveal : t.undercoverReveal}
        </button>

        {showAnswer && (
          <div className="card">
            {assignments.map((a) => (
              <div key={a.name} className="tally-row">
                <span className="tally-name">{a.name}</span>
                <span className="tally-count">{a.role === 'undercover' ? t.undercoverRoleUndercover : t.undercoverRoleCivilian}</span>
              </div>
            ))}
          </div>
        )}

        <div className="bottom-actions">
          <button className="btn primary grow" onClick={startDeal}>
            {t.undercoverRestart}
          </button>
          <button className="btn grow" onClick={() => setPhase('setup')}>
            {t.undercoverBackSetup}
          </button>
        </div>
      </div>
    );
  }

  // ---- 设置：录入玩家 + 语音设置 ----
  return (
    <div className="page">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate('/')} aria-label="back">
          ‹
        </button>
        <h1>{t.toolUndercover}</h1>
        <span className="nav-spacer" />
      </header>

      <p className="ballot-hint">{t.undercoverIntro}</p>

      <h2 className="section-title">{t.teamsPeople(players.length)}</h2>
      <PlayerInput players={players} setPlayers={setPlayers} />

      {ttsSupported() && (
        <>
          <h2 className="section-title">{t.undercoverVoiceSettings}</h2>
          <div className="card">
            <span className="field-label">{t.undercoverRateLabel(rate)}</span>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
            />

            <span className="field-label">{t.undercoverVoiceLabel}</span>
            <select value={voiceURI} onChange={(e) => setVoiceURI(e.target.value)}>
              <option value="">{t.undercoverVoiceDefault}</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name}（{v.lang}）
                </option>
              ))}
            </select>
            {voices.length === 0 && <div className="king-hide" style={{ marginTop: 6 }}>{t.undercoverVoiceHint}</div>}

            <button className="btn block" style={{ marginTop: 10 }} onClick={preview}>
              {t.undercoverPreview}
            </button>
          </div>
        </>
      )}

      <button className="btn primary block" onClick={startDeal} disabled={players.length < 4}>
        {t.undercoverDeal}
      </button>
    </div>
  );
}
