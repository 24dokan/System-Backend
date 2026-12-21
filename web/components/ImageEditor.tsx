'use client';
/**
 * A small picture editor shown before a single picture is uploaded: move and zoom it inside a frame of the
 * right shape, turn it, and adjust brightness and contrast. "Use this picture" hands back a new file.
 * It never makes a picture bigger than it was, so a small photo stays sharp rather than being blown up.
 * Bulk uploads skip it on purpose.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui';

export type Shape = { label: string; ratio: number; width?: number };

/** Largest side the editor ever writes, whatever the source: keeps files light for phones and slow links. */
const MAX_SIDE = 2400;
const FRAME_W = 440;

export function ImageEditor({ file, shapes, title = 'Edit picture', onDone, onSkip, onCancel }: {
  file: File;
  /** The shapes offered. The first one is used to start. With one shape the choice is not shown. */
  shapes: Shape[];
  title?: string;
  onDone: (edited: File) => void;
  /** When given, a button uploads the picture exactly as it is. */
  onSkip?: () => void;
  onCancel: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [problem, setProblem] = useState('');
  const [shape, setShape] = useState(0);
  const [turn, setTurn] = useState(0); // quarter turns, clockwise
  const [zoom, setZoom] = useState(1); // 1 = the picture just covers the frame
  const [pan, setPan] = useState({ x: 0, y: 0 }); // movement from the centre, in frame pixels
  const [bright, setBright] = useState(100);
  const [contrast, setContrast] = useState(100);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => setImg(el);
    el.onerror = () => setProblem('That file could not be opened as a picture.');
    el.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const ratio = shapes[shape]?.ratio ?? 1;
  const frameW = ratio >= 1 ? FRAME_W : Math.round(FRAME_W * ratio);
  const frameH = Math.round(frameW / ratio);
  const quarter = turn % 2 === 1;
  const srcW = img ? (quarter ? img.naturalHeight : img.naturalWidth) : 1;
  const srcH = img ? (quarter ? img.naturalWidth : img.naturalHeight) : 1;
  // Smallest zoom shows the whole picture inside the frame (with white around it); 1 fills the frame.
  const cover = Math.max(frameW / srcW, frameH / srcH);
  const whole = Math.min(frameW / srcW, frameH / srcH);
  const minZoom = Math.min(1, whole / cover);
  const scale = cover * zoom; // frame pixels per source pixel

  useEffect(() => { setZoom(1); setPan({ x: 0, y: 0 }); }, [shape, turn]);

  /** Keeps the picture from being dragged completely out of the frame. */
  const limit = (p: { x: number; y: number }) => {
    const mx = Math.max(0, (srcW * scale - frameW) / 2), my = Math.max(0, (srcH * scale - frameH) / 2);
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  };

  const paint = (ctx: CanvasRenderingContext2D, k: number) => {
    if (!img) return;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, frameW * k, frameH * k);
    ctx.save();
    ctx.filter = `brightness(${bright}%) contrast(${contrast}%)`;
    ctx.translate((frameW / 2 + pan.x) * k, (frameH / 2 + pan.y) * k);
    ctx.rotate((turn * Math.PI) / 2);
    ctx.scale(scale * k, scale * k);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
  };

  useEffect(() => {
    const c = canvas.current; if (!c || !img) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = frameW * dpr; c.height = frameH * dpr;
    const ctx = c.getContext('2d'); if (!ctx) return;
    paint(ctx, dpr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, frameW, frameH, scale, pan, turn, bright, contrast]);

  /** What the saved picture measures: the frame's own detail, never more than the source has, and never more than the wanted width. */
  const out = useMemo(() => {
    if (!img) return { w: 0, h: 0 };
    const native = frameW / scale; // source pixels across the frame
    let w = Math.min(native, shapes[shape]?.width ?? MAX_SIDE, MAX_SIDE);
    let h = w / ratio;
    if (h > MAX_SIDE) { h = MAX_SIDE; w = h * ratio; }
    return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  }, [img, frameW, scale, shape, shapes, ratio]);

  const finish = () => {
    if (!img) return;
    const c = document.createElement('canvas');
    c.width = out.w; c.height = out.h;
    const ctx = c.getContext('2d'); if (!ctx) return;
    paint(ctx, out.w / frameW);
    const png = file.type === 'image/png';
    c.toBlob((blob) => {
      if (!blob) { setProblem('The picture could not be saved. Try another file.'); return; }
      const base = file.name.replace(/\.[^.]+$/, '') || 'picture';
      onDone(new File([blob], `${base}.${png ? 'png' : 'jpg'}`, { type: blob.type }));
    }, png ? 'image/png' : 'image/jpeg', 0.92);
  };

  const small = img && shapes[shape]?.width && out.w < (shapes[shape].width as number) * 0.9;

  return (
    <Modal title={title} onClose={onCancel} wide>
      {problem ? <p className="text-sm font-medium text-red-700">{problem}</p> : !img ? <p className="text-sm text-slate-500">Opening…</p> : (
        <div className="space-y-3">
          {shapes.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {shapes.map((s, i) => <button key={s.label} type="button" onClick={() => setShape(i)} className={i === shape ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}>{s.label}</button>)}
            </div>
          )}
          <div className="flex justify-center rounded-md bg-slate-100 p-3">
            <canvas
              ref={canvas}
              style={{ width: frameW, height: frameH, touchAction: 'none', cursor: 'grab', background: '#fff' }}
              className="border border-slate-300"
              onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }; }}
              onPointerMove={(e) => { const d = drag.current; if (d) setPan(limit({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y })); }}
              onPointerUp={() => { drag.current = null; }}
              onPointerCancel={() => { drag.current = null; }}
            />
          </div>
          <p className="text-center text-xs text-slate-500">Drag the picture to move it. The result is exactly what is inside the frame.</p>
          <label className="flex items-center gap-3 text-sm"><span className="w-20 text-slate-600">Zoom</span>
            <input type="range" className="flex-1" min={minZoom} max={4} step={0.01} value={zoom} onChange={(e) => { const z = Number(e.target.value); setZoom(z); setPan((p) => { const s = cover * z; const mx = Math.max(0, (srcW * s - frameW) / 2), my = Math.max(0, (srcH * s - frameH) / 2); return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) }; }); }} />
          </label>
          <label className="flex items-center gap-3 text-sm"><span className="w-20 text-slate-600">Brightness</span><input type="range" className="flex-1" min={60} max={140} value={bright} onChange={(e) => setBright(Number(e.target.value))} /></label>
          <label className="flex items-center gap-3 text-sm"><span className="w-20 text-slate-600">Contrast</span><input type="range" className="flex-1" min={60} max={140} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} /></label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setTurn((t) => (t + 3) % 4)}>Turn left</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setTurn((t) => (t + 1) % 4)}>Turn right</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setBright(100); setContrast(100); setTurn(0); }}>Reset</button>
            <span className="ml-auto text-xs text-slate-500">Saved at {out.w} x {out.h} px</span>
          </div>
          {small && <p className="text-xs text-amber-700">This is smaller than the {shapes[shape].width} px wide that works best here. It will look soft on large screens.</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
            {onSkip && <button type="button" className="btn-secondary" onClick={onSkip}>Upload as it is</button>}
            <button type="button" className="btn-primary" onClick={finish}>Use this picture</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** The usual shapes. `width` is the width that looks sharp on a big screen; the editor never goes above what the photo holds. */
export const SHAPES = {
  product: [{ label: 'Square', ratio: 1, width: 1200 }, { label: 'Tall (4:5)', ratio: 4 / 5, width: 1200 }, { label: 'Wide (4:3)', ratio: 4 / 3, width: 1200 }] as Shape[],
  logo: [{ label: 'Square', ratio: 1, width: 600 }] as Shape[],
  wide: [{ label: 'Wide (4:1)', ratio: 4, width: 1600 }] as Shape[],
};
