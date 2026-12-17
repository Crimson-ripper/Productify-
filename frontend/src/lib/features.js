// Site-wide feature switches.
// Digital-products marketplace (Shop, Sell, bag, orders): paused by the owner on 2026-11-26
// "until further notice". Set REACT_APP_MARKETPLACE_ENABLED=true at build time to bring it back.
// GPU hosting in Seller Studio is not affected.
export const MARKETPLACE_ENABLED = process.env.REACT_APP_MARKETPLACE_ENABLED === "true";

// Self-serve GPU renting (/rentals): shown as "coming soon" from 2026-12-15 while supply is built up.
// Admins still see the real page. Set REACT_APP_GPU_RENTALS_ENABLED=true at build time to open it again.
export const GPU_RENTALS_ENABLED = process.env.REACT_APP_GPU_RENTALS_ENABLED === "true";

// Site redesign "option A" (clean light, 2026-12-17, branch redesign-a). On by default on this
// branch; build with REACT_APP_THEME=classic to get the old dark marketing look. Main site only.
export const THEME_A = process.env.REACT_APP_THEME !== "classic" && process.env.REACT_APP_SITE !== "play";
