// GPU console helpers, shared by the reserve page, the launch panel, the console home and Credits & usage.
export const DISK_PRICE_PER_GB_HOUR = 0.0002;
export const MIN_CREDITS_TO_LAUNCH = 0.5;
export const hourlyTotal = (price, diskGb) => (Number(price) || 0) + diskGb * DISK_PRICE_PER_GB_HOUR;
export const runtime = (s) => {
  s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h} h ${String(m).padStart(2, "0")} min` : m ? `${m} min ${String(sec).padStart(2, "0")} s` : `${sec} s`;
};
export const clock = (s) => { s = Math.max(0, Math.floor(s)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, "0")).join(":"); };
