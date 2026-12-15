import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Download, Save, RotateCw, FlipHorizontal, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { update, uid, MAX_IMAGES } from "@/lib/creator";

// Creator Studio mini editor: tweak an image in the browser (crop to a format, light/colour, rotate,
// flip, comic caption) and download it or keep it in Outputs. Everything runs locally on a canvas.
const CROPS = [["Original", 0], ["1:1", 1], ["4:5", 4 / 5], ["16:9", 16 / 9], ["9:16", 9 / 16]];
const START = { bright: 100, contrast: 100, sat: 100, warm: 0, rot: 0, flip: false, crop: 0, top: "", bottom: "" };

export default function MiniEditor({ item, onClose, onSaved }) {
  const cv = useRef(null);
  const [img, setImg] = useState(null);
  const [s, setS] = useState(START);
  const set = (k) => (e) => setS((x) => ({ ...x, [k]: e.target.type === "range" ? Number(e.target.value) : e.target.value }));

  useEffect(() => {
    const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => setImg(i); i.src = item.src;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [item.src, onClose]);

  useEffect(() => {
    if (!img || !cv.current) return;
    const side = s.rot % 180 !== 0;
    let sw = img.width, sh = img.height, sx = 0, sy = 0;
    if (s.crop) { const r = s.crop; if (sw / sh > r) { sw = Math.round(sh * r); sx = (img.width - sw) / 2; } else { sh = Math.round(sw / r); sy = (img.height - sh) / 2; } }
    const c = cv.current, W = side ? sh : sw, H = side ? sw : sh;
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.save(); g.clearRect(0, 0, W, H);
    g.filter = `brightness(${s.bright}%) contrast(${s.contrast}%) saturate(${s.sat}%) sepia(${Math.max(0, s.warm)}%) hue-rotate(${s.warm < 0 ? s.warm * 0.6 : 0}deg)`;
    g.translate(W / 2, H / 2); g.rotate((s.rot * Math.PI) / 180); if (s.flip) g.scale(-1, 1);
    g.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
    g.restore();
    const cap = (t, top) => {
      if (!t) return; const fs = Math.round(W / 12); g.font = `900 ${fs}px Archivo, Impact, sans-serif`; g.textAlign = "center";
      g.lineWidth = fs / 7; g.strokeStyle = "#111"; g.fillStyle = "#fff"; g.lineJoin = "round";
      const y = top ? fs * 1.25 : H - fs * 0.5; g.strokeText(t.toUpperCase(), W / 2, y, W * 0.94); g.fillText(t.toUpperCase(), W / 2, y, W * 0.94);
    };
    cap(s.top, true); cap(s.bottom, false);
  }, [img, s]);

  const download = () => {
    const a = document.createElement("a"); a.href = cv.current.toDataURL("image/png"); a.download = "creator-studio-edit.png"; a.click();
  };
  const keep = () => {
    const c = cv.current, k = Math.min(1, 640 / Math.max(c.width, c.height));
    const t = document.createElement("canvas"); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k);
    t.getContext("2d").drawImage(c, 0, 0, t.width, t.height);
    const src = t.toDataURL("image/jpeg", 0.82);
    update((st) => ({ ...st, images: [{ id: uid(), src, title: item.title?.replace(/^Example · /, "Edit of ") || "Edited image", at: new Date().toISOString() }, ...st.images].slice(0, MAX_IMAGES) }));
    toast.success("Saved to Outputs (kept in this browser)."); onSaved?.();
  };

  return createPortal(
    <div className="cx-light cs-ed-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="cs-ed" role="dialog" aria-modal="true" aria-label="Mini editor" data-testid="cs-editor">
        <header className="cs-ed-head">
          <div><small>Mini editor</small><h2>{item.title || "Your image"}</h2></div>
          <button type="button" className="lp-x" onClick={onClose} aria-label="Close editor"><X size={20} /></button>
        </header>
        <div className="cs-ed-body">
          <div className="cs-ed-stage">{img ? <canvas ref={cv} aria-label="Edited image preview" /> : <span className="cs-ed-load">Loading…</span>}</div>
          <div className="cs-ed-tools">
            <h3>Format</h3>
            <div className="cs-chips">{CROPS.map(([l, v]) => <button type="button" key={l} className={s.crop === v ? "cs-chip on" : "cs-chip"} aria-pressed={s.crop === v} onClick={() => setS((x) => ({ ...x, crop: v }))}>{l}</button>)}</div>
            <h3>Light and colour</h3>
            {[["bright", "Brightness", 40, 160], ["contrast", "Contrast", 40, 180], ["sat", "Saturation", 0, 200], ["warm", "Cool / warm", -60, 60]].map(([k, l, a, b]) => (
              <label key={k} className="cs-slider"><span>{l}<b>{s[k]}</b></span><input type="range" min={a} max={b} value={s[k]} onChange={set(k)} /></label>
            ))}
            <h3>Turn</h3>
            <div className="cs-chips">
              <button type="button" className="cs-chip" onClick={() => setS((x) => ({ ...x, rot: (x.rot + 90) % 360 }))}><RotateCw size={14} /> Rotate</button>
              <button type="button" className={s.flip ? "cs-chip on" : "cs-chip"} aria-pressed={s.flip} onClick={() => setS((x) => ({ ...x, flip: !x.flip }))}><FlipHorizontal size={14} /> Flip</button>
            </div>
            <h3>Caption</h3>
            <input className="cs-input" placeholder="Top text" value={s.top} onChange={set("top")} maxLength={60} aria-label="Top caption" />
            <input className="cs-input" placeholder="Bottom text" value={s.bottom} onChange={set("bottom")} maxLength={60} aria-label="Bottom caption" />
          </div>
        </div>
        <footer className="cs-ed-foot">
          <button type="button" className="cs-ghost" onClick={() => setS(START)}><RotateCcw size={15} /> Reset</button>
          <span />
          <button type="button" className="cs-ghost" onClick={download} disabled={!img}><Download size={15} /> Download PNG</button>
          <button type="button" className="primary-button" onClick={keep} disabled={!img} data-testid="cs-editor-save"><Save size={16} /> Save to Outputs</button>
        </footer>
      </section>
    </div>,
    document.body
  );
}
