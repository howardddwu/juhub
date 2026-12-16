import { useEffect, useRef } from 'react';
import { compactPoints, type Stroke } from './sketchLogic';

/**
 * 共享画布：正方形，坐标归一化到 0~1，各手机尺寸不同也能对齐。
 * strokes = 已确认的笔画；live = 别人正在画的那一笔（实时预览）。
 */
export function SketchCanvas({
  strokes,
  live,
  canDraw,
  color,
  onLive,
  onStroke,
}: {
  strokes: Stroke[];
  live: { color: string; pts: number[] }[];
  canDraw: boolean;
  color: string;
  onLive?: (pts: number[]) => void;
  onStroke?: (pts: number[]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<number[] | null>(null);
  const lastSent = useRef(0);

  const paint = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const size = Math.round(rect.width * dpr);
    if (cv.width !== size) {
      cv.width = size;
      cv.height = size;
    }
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size * 0.011);
    const line = (c: string, pts: number[]) => {
      if (pts.length < 2) return;
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.moveTo(pts[0] * size, pts[1] * size);
      // 单点（点一下）画成圆点
      if (pts.length <= 4 && pts[0] === pts[2] && pts[1] === pts[3]) {
        ctx.lineTo(pts[0] * size + 0.1, pts[1] * size);
      }
      for (let i = 2; i + 1 < pts.length; i += 2) ctx.lineTo(pts[i] * size, pts[i + 1] * size);
      ctx.stroke();
    };
    for (const s of strokes) line(s.color, s.pts);
    for (const l of live) line(l.color, l.pts);
    if (drawing.current) line(color, drawing.current);
  };

  useEffect(() => {
    paint();
    const ro = new ResizeObserver(paint);
    if (canvasRef.current) ro.observe(canvasRef.current);
    return () => ro.disconnect();
  });

  const pos = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    return [x, y];
  };

  const finish = () => {
    if (!drawing.current) return;
    const pts = compactPoints(drawing.current);
    drawing.current = null;
    onLive?.([]);
    onStroke?.(pts);
    paint();
  };

  return (
    <canvas
      ref={canvasRef}
      className={`sketch-canvas ${canDraw ? 'can-draw' : ''}`}
      onPointerDown={(e) => {
        if (!canDraw) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = pos(e);
        paint();
      }}
      onPointerMove={(e) => {
        if (!drawing.current) return;
        drawing.current.push(...pos(e));
        paint();
        // 实时把正在画的这一笔发给大家，约 60ms 一次
        const now = Date.now();
        if (onLive && now - lastSent.current > 60) {
          lastSent.current = now;
          onLive(compactPoints(drawing.current));
        }
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
    />
  );
}
