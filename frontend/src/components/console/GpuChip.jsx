import { gpuClass, shortGpu, vramGb } from "@/lib/gpu";
import "@/jugnu.css";

// A chip drawing in the GPU's own colour: 40 cells, lit in proportion to its memory (32 GB = all lit).
export default function GpuChip({ gpu, vram }) {
  const gb = vramGb(vram);
  const lit = Math.min(40, Math.round((gb / 32) * 40));
  return (
    <svg className={`die ${gpuClass(gpu)}`} viewBox="0 0 98 70" role="img" aria-label={`${shortGpu(gpu) || "GPU"} chip${gb ? `, ${gb} GB` : ""}`}>
      <path className="p" d={`${[...Array(7)].map((_, k) => `M${19 + k * 10} 1v5M${19 + k * 10} 64v5`).join("")}M1 20h5M1 35h5M1 50h5M92 20h5M92 35h5M92 50h5`} />
      <rect className="b" x="7" y="7" width="84" height="56" rx="7" />
      <g>{[...Array(40)].map((_, k) => <rect key={k} className={k < lit ? "l" : "o"} x={14 + (k % 8) * 9} y={49 - Math.floor(k / 8) * 9} width="7" height="7" rx="1.5" />)}</g>
    </svg>
  );
}
