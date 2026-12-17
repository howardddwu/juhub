import { useRef } from 'react';
import { BANDS } from './scaleLogic';

export interface Marker {
  id: string;
  color: string;
  label: string;
  value: number;
}

/**
 * 刻度条：左右两端是反义词，0~100。
 * value + onChange = 可拖动的「我的猜测」；target = 显示计分带；markers = 揭晓时所有人的位置。
 */
export function Dial({
  left,
  right,
  value,
  onChange,
  target,
  markers = [],
}: {
  left: string;
  right: string;
  value?: number | null;
  onChange?: (v: number) => void;
  target?: number | null;
  markers?: Marker[];
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const at = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * 100);
  };

  return (
    <div className="scale-dial">
      <div className="scale-ends">
        <span>◀ {left}</span>
        <span>{right} ▶</span>
      </div>
      <div
        ref={trackRef}
        className={`scale-track ${onChange ? 'editable' : ''}`}
        onPointerDown={(e) => {
          if (!onChange) return;
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onChange(at(e.clientX));
        }}
        onPointerMove={(e) => {
          if (dragging.current && onChange) onChange(at(e.clientX));
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {target != null &&
          [...BANDS].reverse().map(([w, pts]) => (
            <div
              key={w}
              className={`scale-band b${pts}`}
              style={{ left: `${Math.max(0, target - w)}%`, width: `${Math.min(100, target + w) - Math.max(0, target - w)}%` }}
            >
              {w === BANDS[0][0] && <span className="scale-band-pts">{pts}</span>}
            </div>
          ))}
        {target != null && <div className="scale-target" style={{ left: `${target}%` }} />}
        {[25, 50, 75].map((x) => (
          <div key={x} className="scale-tick" style={{ left: `${x}%` }} />
        ))}
        {markers.map((m, i) => (
          <div
            key={m.id}
            className="scale-marker"
            style={{ left: `${m.value}%`, background: m.color, top: `${-6 - (i % 3) * 16}px` }}
            title={m.label}
          >
            <span className="scale-marker-label">{[...m.label][0]}</span>
          </div>
        ))}
        {value != null && <div className="scale-thumb" style={{ left: `${value}%` }} />}
      </div>
    </div>
  );
}
