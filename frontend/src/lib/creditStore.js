import { api, getErrorMessage } from "@/lib/api";
import { track } from "@/lib/analytics";
import { creditsChanged } from "@/contexts/CreditsContext";

// Credit store helpers (2026-12-26): the checkout shared by the store, Usage and Pricing, and links into the store.

const loadRazorpay = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve();
  const s = document.createElement("script");
  s.src = "https://checkout.razorpay.com/v1/checkout.js";
  s.onload = () => resolve();
  s.onerror = () => reject(new Error("Couldn't load the payment window. Check your connection and try again."));
  document.body.appendChild(s);
});

/** Razorpay Standard Checkout: our backend creates the order, Razorpay's popup takes the payment, and the backend adds
 *  the credits only after checking it with Razorpay (also when this tab is closed: webhook + a check every 10 minutes).
 *  Resolves to { status: "paid", added, balance } | { status: "cancelled" } | { status: "waiting" }; rejects with a message. */
export async function buyCredits({ plan_id, amount_usd, name, credits }) {
  let o;
  try {
    await loadRazorpay();
    o = (await api.post("/payments/razorpay/order", { plan_id, amount_usd })).data;
  } catch (err) {
    throw new Error(getErrorMessage(err, err?.response ? "Couldn't start the payment" : err?.message || "Couldn't start the payment"));
  }
  track("checkout_start", { plan: plan_id });
  return new Promise((resolve, reject) => {
    let paid = false, failure = "";
    const rzp = new window.Razorpay({
      key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency,
      name: "Productify", description: `${name}: ${credits} credits`, prefill: o.prefill, theme: { color: "#c8f560" },
      handler: async (resp) => {
        paid = true;
        try {
          const { data } = await api.post("/payments/razorpay/verify", resp);
          track("purchase", { plan: plan_id });
          creditsChanged();
          resolve({ status: "paid", added: data.added, balance: data.compute_credits });
        } catch {
          resolve({ status: "waiting" });
        }
      },
      modal: { ondismiss: () => { if (paid) return; if (failure) reject(new Error(failure)); else resolve({ status: "cancelled" }); } },
    });
    // The window stays open after a failed try so the buyer can retry; the reason is shown if they close it.
    rzp.on("payment.failed", (r) => { failure = r?.error?.description || "Payment failed. If money left your account, it's refunded automatically."; });
    rzp.open();
  });
}

/** A link into the store that knows what the user was doing: how much they're short, and where to send them back. */
export const storeLink = ({ need = 0, back = "", what = "" } = {}) => {
  const q = new URLSearchParams();
  if (need > 0) q.set("need", (Math.ceil(need * 100) / 100).toFixed(2));
  if (back) q.set("back", back);
  if (what) q.set("for", what);
  const s = q.toString();                       // not q.size: older Safari does not have it
  return `/credits${s ? `?${s}` : ""}`;
};
/** Only paths on this site; anything else in ?back= is ignored. */
export const safeBack = (p) => (/^\/[^/\\]/.test(p || "") ? p : "");
