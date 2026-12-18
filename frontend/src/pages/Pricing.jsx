import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import SEO from "@/components/SEO";
import { ctaProps } from "@/lib/analytics";
import { ROUTES } from "@/lib/routes";
import CreditPlans from "@/components/CreditPlans";

const RENTER = [
  ["Hourly price", "Each provider sets an hourly price for their machine. You see it on the machine's page before you start."],
  ["Storage", "The disk you choose for an instance adds $0.0002 per GB per hour. A 50 GB disk adds $0.01 per hour."],
  ["When billing starts and stops", "Cost is calculated from the seconds the instance is running, at the hourly rate. It starts when the instance starts and stops when you stop it."],
  ["Bandwidth", "Included in the hourly price. There is no separate charge for data you download or upload."],
  ["Currency", "Prices and credits are in US dollars; your card or UPI payment is converted by the payment provider. Productify is not registered for GST, so no GST is added to your payment."],
];

const PROVIDER = [
  ["Platform fee", "Productify keeps 10% of rental revenue on the Free seller plan. Paid seller plans aren't available yet."],
  ["Withdrawals", "Withdraw once your balance is at least $10. Each request is reviewed, then paid to bank, PayPal or UPI."],
  ["No guaranteed income", "Earnings depend on utilisation, your price, power costs and downtime. Your machine may not be rented at all."],
];

function Rows({ rows }) {
  return <dl className="lp-dl">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export default function Pricing() {
  return (
    <>
      <SEO
        title="Pricing — how GPU rental billing works · Productify"
        description="How Productify charges for GPU compute: provider-set hourly prices, per-second metering, storage, the 10% platform fee and provider withdrawals. Payments are in test mode during the closed beta."
        path={ROUTES.pricing}
      />
      <section className="page-hero lp-hero">
        <figure className="lp-hero-fig"><img src="/img/gx-rtx3090.jpg" width="1600" height="1067" alt="A Gigabyte GeForce RTX 3090 graphics card on a wooden desk" /></figure>
        <div className="eyebrow">Pricing</div>
        <h1>How billing works</h1>
        <p>There's no fixed price list: providers set their own hourly prices. This page explains how a rental is charged, and what providers receive.</p>
      </section>

      <section className="lp-section">
        <p className="lp-disclaimer">Closed beta: payments are in test mode, so no real money is charged or paid out yet.</p>
      </section>

      <section className="lp-section lp-tint" aria-labelledby="pr-renter">
        <div className="lp-cols">
          <div><div className="eyebrow">For renters</div><h2 id="pr-renter">What you pay</h2></div>
          <Rows rows={RENTER} />
        </div>
      </section>

      <section className="lp-section" aria-labelledby="pr-credits">
        <div className="eyebrow">Credits</div>
        <h2 id="pr-credits">Start free, top up later</h2>
        <CreditPlans />
        <p className="lp-small">Questions about credits or a charge? Email <a href="mailto:billing@productifynow.com">billing@productifynow.com</a>.</p>
      </section>

      <section className="lp-section lp-tint" aria-labelledby="pr-provider">
        <div className="lp-cols">
          <div><div className="eyebrow">For providers</div><h2 id="pr-provider">What you receive</h2></div>
          <Rows rows={PROVIDER} />
        </div>
      </section>

      <section className="lp-cta">
        <h2>Estimate what your work will cost</h2>
        <p>Pick what you want to run and how often, and see an estimate in seconds.</p>
        <div className="hero-actions">
          <Link to={ROUTES.rentCompute} state={{ scrollTo: "lp-calc" }} className="primary-button" {...ctaProps("pricing_estimate")}>Open the cost calculator <ArrowRight size={17} /></Link>
          <Link to={ROUTES.waitlist} className="text-button" {...ctaProps("pricing_waitlist")}>Join renter waitlist <ArrowRight size={15} /></Link>
        </div>
      </section>
    </>
  );
}
