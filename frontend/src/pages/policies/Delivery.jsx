import PolicyLayout from "./PolicyLayout";

export default function Delivery() {
  return (
    <PolicyLayout
      title="Service Delivery & Shipping Policy"
      description="Productify sells online services only. How and when credits, GPU rentals and Gamezone sessions are delivered."
      path="/legal/delivery"
    >
      <h2>1. Nothing is shipped</h2>
      <p>Productify sells online services only: prepaid credits, on-demand cloud GPU and computer rental billed by usage, and Gamezone streaming sessions. We do not sell or ship physical goods, so no shipping charges apply and there is no delivery address.</p>

      <h2>2. How purchases are delivered</h2>
      <ul>
        <li><b>Credits</b>: added to your Productify account as soon as the payment provider confirms the payment, usually within a few minutes. You can see them on your profile.</li>
        <li><b>GPU and computer rentals</b>: start from your account when you choose a machine. Connection details appear on the instance page once the machine is ready, usually within a few minutes.</li>
        <li><b>Gamezone sessions</b>: start from your account on the Gamezone site and connect through the Arcadia app or the browser.</li>
      </ul>
      <p>You receive an email confirmation for payments at the address on your account.</p>

      <h2>3. If something isn't delivered</h2>
      <p>If credits don't appear within 24 hours of a successful payment, or a machine doesn't start, email <a href="mailto:billing@productifynow.com">billing@productifynow.com</a> with your account email and payment reference. We reply within 24 hours on working days. Unused time on a machine that never became available is refunded as described in the <a href="/legal/refunds">Refund Policy</a>.</p>

      <h2>4. Where we deliver</h2>
      <p>Services are delivered online wherever our website and payment providers are available, subject to the <a href="/legal/terms">Terms of Service</a> and <a href="/legal/acceptable-use">Acceptable Use Policy</a>.</p>
    </PolicyLayout>
  );
}
