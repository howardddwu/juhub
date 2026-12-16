import { useState } from 'react';
import { useI18n } from '../../shared/i18n';
import { navigate } from '../../router';
import { HueBoard } from './HueBoard';
import { cellLabel, colorAt, drawTargets, guessPoints, inkOn, sameCell, type Cell, type Marker } from './hueLogic';

/**
 * 简易版：不录人、不计分。App 随机出一个颜色，出题人按住看答案、口头给提示，
 * 大家在色板上点格子放编号标记（再点一次取消），点「揭晓」看答案和每个标记的得分。
 */
export function QuickGame() {
  const { t } = useI18n();
  const [target, setTarget] = useState<Cell>(() => drawTargets(1)[0]);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [peek, setPeek] = useState(false);
  const [round, setRound] = useState(1);

  const toggle = (cell: Cell) => {
    if (revealed) return;
    const exists = markers.some((m) => sameCell(m.cell, cell));
    if (exists) {
      setMarkers(markers.filter((m) => !sameCell(m.cell, cell)));
    } else {
      // 编号取最小的空位，删掉一个后再放会补回来
      const used = new Set(markers.map((m) => m.player));
      let n = 1;
      while (used.has(String(n))) n++;
      setMarkers([...markers, { player: String(n), cell }]);
    }
  };

  const next = () => {
    setTarget(drawTargets(1)[0]);
    setMarkers([]);
    setRevealed(false);
    setRound(round + 1);
  };

  const sorted = [...markers].sort((a, b) => Number(a.player) - Number(b.player));

  return (
    <div className="page hue-page hue-wide">
      <header className="nav">
        <button className="icon-btn" onClick={() => navigate('/hue')} aria-label="back">
          ‹
        </button>
        <h1>{t.hueQuick}</h1>
        <span className="nav-spacer" />
      </header>

      <div className="hue-banner">
        <span className="game-kicker">{t.hueQuickRound(round)}</span>
        {revealed ? (
          <span className="hue-preview" style={{ background: colorAt(target), color: inkOn(target) }}>
            {cellLabel(target)}
          </span>
        ) : (
          <span className="game-kicker">{t.hueQuickTapHint}</span>
        )}
      </div>

      <HueBoard markers={markers} target={revealed ? target : null} onPick={revealed ? undefined : toggle} />

      {revealed && sorted.length > 0 && (
        <div className="card hue-quick-scores">
          {sorted.map((m) => (
            <span key={m.player} className="hue-quick-score">
              <b>{m.player}</b> {cellLabel(m.cell)} · +{guessPoints(target, m.cell)}
            </span>
          ))}
        </div>
      )}

      {!revealed && (
        <>
          <button
            className="btn block hue-peek"
            onPointerDown={() => setPeek(true)}
            onPointerUp={() => setPeek(false)}
            onPointerLeave={() => setPeek(false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            {t.hueQuickPeek}
          </button>
          {peek && (
            <div className="hue-peek-overlay" style={{ background: colorAt(target), color: inkOn(target) }}>
              {cellLabel(target)}
            </div>
          )}
        </>
      )}

      <div className="bottom-actions">
        {revealed ? (
          <button className="btn primary grow" onClick={next}>
            {t.hueQuickNext}
          </button>
        ) : (
          <>
            <button className="btn primary grow" onClick={() => setRevealed(true)}>
              {t.hueQuickReveal}
            </button>
            <button className="btn grow" onClick={next}>
              {t.hueQuickSkip}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
