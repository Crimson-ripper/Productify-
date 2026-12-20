// Creator Studio dashboard (2026-12-15): open-source recipes for the Lab, example art, and the
// per-browser store for templates, ideas, edited images and Lab machines. Prompt-to-image on our side
// is not built yet, so nothing here claims to generate; the Lab runs recipes on a machine the user rents.

// Only models whose licences allow commercial use of the output (CLAUDE.md honesty rules).
export const RECIPES = [
  { id: "flux-schnell", kind: "Image", name: "FLUX.1 [schnell]", licence: "Apache 2.0", vram: 24,
    repo: "black-forest-labs/FLUX.1-schnell", about: "Fast, sharp images from a text prompt in about 4 steps.", steps: 4, guidance: 0 },
  { id: "sdxl", kind: "Image", name: "Stable Diffusion XL", licence: "CreativeML Open RAIL++-M", vram: 10,
    repo: "stabilityai/stable-diffusion-xl-base-1.0", about: "The most widely used open image model; huge choice of styles.", steps: 30, guidance: 6 },
  { id: "qwen-image", kind: "Image", name: "Qwen-Image", licence: "Apache 2.0", vram: 40,
    repo: "Qwen/Qwen-Image", about: "Good at scenes with several characters and at text inside images.", steps: 30, guidance: 4 },
  { id: "wan-t2v", kind: "Video", name: "Wan 2.1 text-to-video 1.3B", licence: "Apache 2.0", vram: 8,
    repo: "Wan-AI/Wan2.1-T2V-1.3B-Diffusers", about: "Short 480p clips from a prompt; runs on an 8 GB card.", steps: 30, guidance: 5 },
  { id: "chatterbox", kind: "Voice", name: "Chatterbox TTS", licence: "MIT", vram: 6,
    repo: "resemble-ai/chatterbox", about: "Natural narration voice from text, with emotion control.", steps: 0, guidance: 0 },
  { id: "whisper", kind: "Captions", name: "Whisper", licence: "MIT", vram: 6,
    repo: "openai/whisper", about: "Turns a voice track into timed subtitles (.srt).", steps: 0, guidance: 0 },
];
export const recipeById = (id) => RECIPES.find((r) => r.id === id) || RECIPES[0];

export const STYLES = [
  { id: "manhwa", name: "Manhwa", add: "manhwa webtoon style, clean line art, detailed cel shading, dramatic lighting" },
  { id: "anime", name: "Anime", add: "anime style, vibrant colours, crisp line art" },
  { id: "comic", name: "Comic B&W", add: "black and white manga, screentone shading, ink lines" },
  { id: "cinema", name: "Cinematic", add: "cinematic still, soft film grain, shallow depth of field" },
  { id: "none", name: "No style", add: "" },
];
export const RATIOS = [["1:1", 1024, 1024], ["4:5", 896, 1120], ["16:9", 1344, 768], ["9:16", 768, 1344]];

// Our own art from the "Unpaid Debt" manhwa, shown only as labelled examples.
export const EXAMPLES = ["p083", "p033", "p021", "p055", "p008", "p046", "p067", "p080", "p088"].map((n) => ({
  id: `ex-${n}`, src: `/img/cs/${n}.webp`, title: "Example · The Unpaid Debt", example: true,
}));
// Hero posters (Higgsfield-style fanned cards), our own art.
export const POSTERS = [
  { src: "/img/cs/p021.webp", title: "THE UNPAID DEBT", sub: "Episode 1 · Manhwa" },
  { src: "/img/cs/p083.webp", title: "GOLD EYES", sub: "Character · Kael" },
  { src: "/img/cs/p055.webp", title: "THE LEDGER", sub: "Episode 2 · Teaser" },
];

// Composer chips (Cinema Studio pattern). Each adds plain words to the prompt.
export const CAMERAS = [["auto", "Auto", ""], ["close", "Close-up", "close-up shot"], ["medium", "Medium shot", "medium shot"], ["wide", "Wide shot", "wide establishing shot"], ["low", "Low angle", "low angle shot"], ["over", "Over the shoulder", "over-the-shoulder shot"], ["top", "Top down", "top-down view"]];
export const PALETTES = [["auto", "Auto", ""], ["noir", "Ink noir", "black and white with deep shadows"], ["warm", "Warm gold", "warm golden palette"], ["cold", "Cold blue", "cold blue night palette"], ["blood", "Crimson", "crimson and black palette"], ["pastel", "Pastel", "soft pastel palette"]];
export const LIGHTS = [["auto", "Auto", ""], ["rim", "Rim light", "strong rim light"], ["moon", "Moonlight", "moonlight"], ["neon", "Neon", "neon lighting"], ["candle", "Candle", "candlelight"], ["golden", "Golden hour", "golden hour sunlight"]];
export const ELEMENT_KINDS = [["character", "Characters"], ["location", "Locations"], ["prop", "Props"], ["faction", "Factions"]];
const pick = (list, id) => list.find((x) => x[0] === id)?.[2] || "";
// @name in the prompt is replaced with that element's description, so faces and places stay the same.
export function composePrompt({ text, style, camera, palette, light }, elements = []) {
  let t = (text || "").trim();
  for (const e of elements) t = t.replace(new RegExp(`@${e.tag}(?![a-z0-9_])`, "gi"), e.desc ? `${e.name} (${e.desc})` : e.name);
  return [t, STYLES.find((s) => s.id === style)?.add, pick(CAMERAS, camera), pick(PALETTES, palette), pick(LIGHTS, light)].filter(Boolean).join(", ");
}
export const tagOf = (name) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "element";

// ---- per-browser store (localStorage; every access guarded) ----
const KEY = "pfy_cs_v1";
// lore (Lore map, 2026-12-20): links between elements, plot threads across chapters, and node positions.
export const blankLore = () => ({ chapters: 8, links: [], threads: [], pos: {} });
const blank = { templates: [], ideas: [], images: [], machines: [], elements: [], favs: [], lore: blankLore() };
export function load() {
  try { return { ...blank, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...blank }; }
}
export function save(next) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); return true; } catch { return false; }
}
export function update(fn) { const s = load(); const n = fn(s) || s; return save(n) ? n : s; }
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const MAX_IMAGES = 24;

// Prompt text for a template: the user's prompt plus the style words.
export const fullPrompt = (prompt, styleId) => [prompt.trim(), STYLES.find((s) => s.id === styleId)?.add].filter(Boolean).join(", ");

// Setup script the user pastes into the rented machine's terminal (PyTorch template).
export function script(t) {
  const r = recipeById(t.recipe);
  const [, w, h] = RATIOS.find((x) => x[0] === t.ratio) || RATIOS[0];
  const p = JSON.stringify(fullPrompt(t.prompt || "a quiet servant holding an old ledger, night courtyard", t.style));
  const neg = JSON.stringify(t.negative || "blurry, extra fingers, watermark, text");
  const head = `# Productify Creator Studio · template "${t.name}" · ${r.name} (${r.licence})\nmkdir -p ~/outputs && cd ~/outputs\n`;
  if (r.kind === "Image") return head + `pip install -q -U diffusers transformers accelerate sentencepiece protobuf
cat > make.py <<'PY'
import torch, time
from diffusers import DiffusionPipeline
pipe = DiffusionPipeline.from_pretrained("${r.repo}", torch_dtype=torch.bfloat16).to("cuda")
for i in range(${t.count || 4}):
    seed = ${Number(t.seed) || 0} + i
    img = pipe(prompt=${p}, ${r.id === "flux-schnell" ? "" : `negative_prompt=${neg}, `}width=${w}, height=${h},
               num_inference_steps=${t.steps || r.steps}, guidance_scale=${t.guidance ?? r.guidance},
               generator=torch.Generator("cuda").manual_seed(seed)).images[0]
    img.save(f"${t.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-{int(time.time())}-{seed}.png"); print("saved", seed)
PY
python make.py && ls -lh ~/outputs`;
  if (r.kind === "Video") return head + `pip install -q -U diffusers transformers accelerate ftfy imageio imageio-ffmpeg
cat > make.py <<'PY'
import torch
from diffusers import AutoencoderKLWan, WanPipeline
from diffusers.utils import export_to_video
vae = AutoencoderKLWan.from_pretrained("${r.repo}", subfolder="vae", torch_dtype=torch.float32)
pipe = WanPipeline.from_pretrained("${r.repo}", vae=vae, torch_dtype=torch.bfloat16).to("cuda")
frames = pipe(prompt=${p}, negative_prompt=${neg}, height=480, width=832, num_frames=81,
              guidance_scale=${t.guidance ?? r.guidance}, num_inference_steps=${t.steps || r.steps}).frames[0]
export_to_video(frames, "clip.mp4", fps=16); print("saved clip.mp4")
PY
python make.py && ls -lh ~/outputs`;
  if (r.id === "chatterbox") return head + `pip install -q chatterbox-tts
cat > make.py <<'PY'
import torchaudio
from chatterbox.tts import ChatterboxTTS
model = ChatterboxTTS.from_pretrained(device="cuda")
wav = model.generate(${JSON.stringify(t.prompt || "He kept count. Six thousand, two hundred and fourteen times.")}, exaggeration=0.6)
torchaudio.save("voice.wav", wav, model.sr); print("saved voice.wav")
PY
python make.py && ls -lh ~/outputs`;
  return head + `pip install -q -U openai-whisper
# put your audio file in ~/outputs first (for example voice.wav), then:
whisper voice.wav --model medium --output_format srt && ls -lh ~/outputs`;
}
