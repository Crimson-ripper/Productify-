import { useEffect, useState } from "react";
import { api } from "@/lib/api";

// Show USD prices in the visitor's own currency as well (approximate; credits are charged in USD).
// The currency comes from the browser's region (language or time zone), the rates from
// GET /currency/rates (USD base). Falls back to USD only.
const EURO = ["AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES"];
const BY_COUNTRY = { IN: "INR", GB: "GBP", CA: "CAD", AU: "AUD", JP: "JPY", ...Object.fromEntries(EURO.map((c) => [c, "EUR"])) };
const BY_ZONE = { "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Europe/London": "GB", "Asia/Tokyo": "JP" };

export function visitorCurrency() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (BY_ZONE[zone]) return BY_COUNTRY[BY_ZONE[zone]];
    for (const lang of navigator.languages || [navigator.language]) {
      const region = (lang || "").split("-")[1]?.toUpperCase();
      if (region && BY_COUNTRY[region]) return BY_COUNTRY[region];
    }
  } catch { /* keep USD */ }
  return "USD";
}

let ratesPromise = null;

/** Returns { ccy, local(usd) } — local() formats a USD amount in the visitor's currency, or null for USD visitors. */
export function useLocalPrice() {
  const [ccy] = useState(visitorCurrency);
  const [rate, setRate] = useState(null);
  useEffect(() => {
    if (ccy === "USD") return;
    ratesPromise = ratesPromise || api.get("/currency/rates").then((r) => r.data?.data?.currencies || {}).catch(() => ({}));
    ratesPromise.then((c) => setRate(c[ccy]?.rate_against_usd || null));
  }, [ccy]);
  const local = (usd) => {
    if (ccy === "USD" || !rate) return null;
    const v = Number(usd || 0) * rate;
    const digits = ccy === "JPY" || v >= 100 ? 0 : 2;
    return new Intl.NumberFormat(ccy === "INR" ? "en-IN" : "en-US", { style: "currency", currency: ccy, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
  };
  return { ccy, local };
}
