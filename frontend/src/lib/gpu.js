// One colour per GPU model across the console (2026-12-26). Unknown models share a neutral colour (g-other).
const KEYS = [["5090", "g5090"], ["4090", "g4090"], ["4080", "g4080"], ["3090", "g3090"], ["4070", "g4070"], ["4060", "g4060"], ["3060", "g3060"]];
export const gpuClass = (name) => (KEYS.find(([m]) => new RegExp(`\\b${m}\\b`).test(String(name || ""))) || [, "g-other"])[1];
export const shortGpu = (g) => String(g || "").replace(/^NVIDIA\s+/i, "").replace(/^GeForce\s+/i, "").trim();
export const vramGb = (v) => { const m = String(v ?? "").match(/\d+(\.\d+)?/); const n = m ? parseFloat(m[0]) : 0; return n > 512 ? n / 1024 : n; };

// What a credit-ledger row was spent on. GPU rentals carry the model in their label ("GPU rental · RTX 4090 · 12 min").
// Gifts and manual adjustments are not usage, so they return null.
export function spentOn(e) {
  if (!(e.delta < 0) || e.kind === "gift_out" || e.kind === "adjustment") return null;
  if (e.kind === "rental") return { name: shortGpu(String(e.label || "").split(" · ")[1]) || "GPU", cls: gpuClass(e.label) };
  if (e.kind === "gamezone") return { name: "Gamezone", cls: "g-play" };
  return { name: "Originals", cls: "g-orig" };
}
