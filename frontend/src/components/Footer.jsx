import { Link } from "react-router-dom";
import { OPEN_COOKIE_SETTINGS } from "@/components/CookieBanner";
import { MARKETPLACE_ENABLED } from "@/lib/features";
import { GZ_NAME, IS_PLAY, MAIN_URL, PLAY_URL } from "@/lib/site";

const cookieSettings = () => window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS));

// play.productifynow.com: gaming links only, plus where it comes from.
function PlayFooter() {
  return (
    <footer data-testid="site-footer">
      <div className="footer-grid">
        <div>
          <Link to="/" className="brand"><span className="brand-mark">{GZ_NAME[0]}</span><span>{GZ_NAME.toLowerCase()}<span className="brand-dot">.</span></span></Link>
          <p className="footer-tag">Play your own PC games on a cloud GPU near you. Closed pilot, Windows only for now.</p>
          <a className="footer-mail" href="mailto:support@productifynow.com">support@productifynow.com</a>
        </div>
        <div className="footer-col">
          <h5>{GZ_NAME}</h5>
          <Link to="/">Play</Link>
          <Link to="/games">Games</Link>
          <Link to="/originals">Originals</Link>
          <Link to="/originals/studio">Upload your game</Link>
          <Link to="/instances">My sessions</Link>
          <Link to="/legal/contact">Contact</Link>
        </div>
        <div className="footer-col">
          <h5>Productify</h5>
          <a href={MAIN_URL}>Rent GPU compute</a>
          <a href={`${MAIN_URL}/earn-with-hardware`}>Earn with hardware</a>
          <a href={`${MAIN_URL}/faq`}>FAQ</a>
        </div>
        <div className="footer-col">
          <h5>Legal</h5>
          <Link to="/legal/privacy" data-testid="footer-privacy-link">Privacy</Link>
          <Link to="/legal/terms" data-testid="footer-terms-link">Terms</Link>
          <Link to="/legal/refunds" data-testid="footer-refunds-link">Refunds</Link>
          <Link to="/legal/cookies" data-testid="footer-cookies-link">Cookies</Link>
          <Link to="/legal/acceptable-use" data-testid="footer-aup-link">Acceptable use</Link>
          <Link to="/legal/delivery" data-testid="footer-delivery-link">Service delivery</Link>
          <button type="button" className="footer-linkbtn" onClick={cookieSettings}>Cookie settings</button>
        </div>
      </div>
      <div className="footer-bar">
        <span>© {new Date().getFullYear()} {GZ_NAME} by Productify</span>
        <span>play.productifynow.com</span>
      </div>
      <div className="footer-mark" aria-hidden="true">{GZ_NAME.toLowerCase()}</div>
    </footer>
  );
}

export default function Footer() {
  if (IS_PLAY) return <PlayFooter />;
  return (
    <footer data-testid="site-footer">
      <div className="footer-grid">
        <div>
          <Link to="/" className="brand"><span className="brand-mark">P</span><span>productify<span className="brand-dot">.</span></span></Link>
          <p className="footer-tag">Rent a GPU by the second. Or rent out yours. Closed beta.</p>
          <p className="footer-tag footer-biz">Productify · Singrauli, Madhya Pradesh, India · we reply within 24 hours</p>
          <a className="footer-mail" href="mailto:support@productifynow.com">support@productifynow.com</a>
        </div>
        <div className="footer-col">
          <h5>Productify</h5>
          <Link to="/rent-compute">Rent compute</Link>
          <Link to="/earn-with-hardware">Earn with hardware</Link>
          <Link to="/pricing">Pricing</Link>
          <Link to="/security">Security</Link>
          <Link to="/faq">FAQ</Link>
          <Link to="/about">About</Link>
          <Link to="/status">Status & changelog</Link>
        </div>
        {MARKETPLACE_ENABLED && (
          <div className="footer-col">
            <h5>Shop</h5>
            <Link to="/shop">All products</Link>
            <Link to="/shop?category=Software">Software</Link>
            <Link to="/shop?category=Design">Design</Link>
            <Link to="/shop?category=Development">Development</Link>
            <Link to="/shop?category=Creative">Creative</Link>
          </div>
        )}
        <div className="footer-col">
          <h5>Compute</h5>
          <Link to="/rentals">GPU rentals</Link>
          {PLAY_URL ? <a href={PLAY_URL}>Gamezone</a> : <Link to="/gamezone">Gamezone</Link>}
          <Link to="/instances">My instances</Link>
        </div>
        <div className="footer-col">
          <h5>Sellers</h5>
          {MARKETPLACE_ENABLED && <Link to="/sell">How selling works</Link>}
          <Link to="/seller-studio">Seller studio</Link>
          <Link to="/legal/contact">Contact</Link>
        </div>
        <div className="footer-col">
          <h5>Legal</h5>
          <Link to="/legal/privacy" data-testid="footer-privacy-link">Privacy</Link>
          <Link to="/legal/terms" data-testid="footer-terms-link">Terms</Link>
          <Link to="/legal/refunds" data-testid="footer-refunds-link">Refunds</Link>
          <Link to="/legal/cookies" data-testid="footer-cookies-link">Cookies</Link>
          <Link to="/legal/acceptable-use" data-testid="footer-aup-link">Acceptable use</Link>
          <Link to="/legal/delivery" data-testid="footer-delivery-link">Service delivery</Link>
          <button type="button" className="footer-linkbtn" onClick={cookieSettings}>Cookie settings</button>
        </div>
      </div>
      <div className="footer-bar">
        <span>© {new Date().getFullYear()} Productify</span>
        <span>productifynow.com</span>
      </div>
      <div className="footer-mark" aria-hidden="true">productify</div>
    </footer>
  );
}
