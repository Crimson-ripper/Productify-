import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { MARKETPLACE_ENABLED } from "@/lib/features";

// Shop, Sell, bag and orders are paused: their old links go to the homepage.
const market = (page) => (MARKETPLACE_ENABLED ? page : <Navigate to="/" replace />);
import { track } from "@/lib/analytics";
import { IS_PLAY, MAIN_URL, PLAY_URL } from "@/lib/site";
import { Toaster } from "sonner";
import "@/App.css";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { CartProvider } from "@/contexts/CartContext";
import { CreditsProvider } from "@/contexts/CreditsContext";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Jugnu } from "@/components/console/Jugnu";
import ComputeApp, { isConsolePath } from "@/components/ComputeApp";
import ComputeHome from "@/pages/ComputeHome";
import GamezoneApp, { isGamezoneAppPath } from "@/components/GamezoneApp";
import GzHome from "@/pages/play/GzHome";
import GzPlay from "@/pages/play/GzPlay";
import GzArcadia from "@/pages/play/GzArcadia";
import GzSessions from "@/pages/play/GzSessions";
import GzHelp from "@/pages/play/GzHelp";
import ProtectedRoute from "@/components/ProtectedRoute";
import AuthCallback from "@/components/AuthCallback";
import Home from "@/pages/Home";
import RentCompute from "@/pages/RentCompute";
import EarnWithHardware from "@/pages/EarnWithHardware";
import Waitlist from "@/pages/Waitlist";
import Apply from "@/pages/Apply";
import Pricing from "@/pages/Pricing";
import Security from "@/pages/Security";
import Faq from "@/pages/Faq";
import CreatorApp, { isCreatorPath } from "@/components/CreatorApp";
import CsStudio from "@/pages/creator/CsStudio";
import CsLab from "@/pages/creator/CsLab";
import CsOutputs from "@/pages/creator/CsOutputs";
import CsElements from "@/pages/creator/CsElements";
import CsLore from "@/pages/creator/CsLore";
import CsStory from "@/pages/creator/CsStory";
import Shop from "@/pages/Shop";
import Rentals from "@/pages/Rentals";
import ProductDetail from "@/pages/ProductDetail";
import RentalDetail from "@/pages/RentalDetail";
import Sell from "@/pages/Sell";
import Cart from "@/pages/Cart";
import Checkout from "@/pages/Checkout";
import PaymentProcessing from "@/pages/PaymentProcessing";
import PaymentSuccess from "@/pages/PaymentSuccess";
import PaymentCancel from "@/pages/PaymentCancel";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import Profile from "@/pages/Profile";
import Usage from "@/pages/Usage";
import CreditStore from "@/pages/CreditStore";
import ArcadiaSignIn from "@/pages/ArcadiaSignIn";
import Orders from "@/pages/Orders";
import DashboardHome from "@/pages/DashboardHome";
import SellerDashboard from "@/pages/SellerDashboard";
import SellerOnboarding from "@/pages/SellerOnboarding";
import MyInstances from "@/pages/MyInstances";
import InstanceDetail from "@/pages/InstanceDetail";
import GpuRentalSpace from "@/pages/GpuRentalSpace";
import Gamezone from "@/pages/Gamezone";
import GameHostSelect from "@/pages/GameHostSelect";
import GameSession from "@/pages/GameSession";
import GameGuides from "@/pages/GameGuides";
import GameGuide from "@/pages/GameGuide";
import Originals, { AllOriginals, OriginalCreators } from "@/pages/Originals";
import OriginalCreator from "@/pages/OriginalCreator";
import OriginalMyPage from "@/pages/OriginalMyPage";
import OriginalApprovals from "@/pages/OriginalApprovals";
import OriginalGame from "@/pages/OriginalGame";
import OriginalsStudio from "@/pages/OriginalsStudio";
import OriginalsReview from "@/pages/OriginalsReview";
import NotFound from "@/pages/NotFound";
import About from "@/pages/About";
import Status from "@/pages/Status";
import PrivacyPolicy from "@/pages/policies/PrivacyPolicy";
import Terms from "@/pages/policies/Terms";
import Refund from "@/pages/policies/Refund";
import Cookies from "@/pages/policies/Cookies";
import AcceptableUse from "@/pages/policies/AcceptableUse";
import Delivery from "@/pages/policies/Delivery";
import Contact from "@/pages/policies/Contact";
import CookieBanner from "@/components/CookieBanner";
import VerifyEmailBar from "@/components/VerifyEmailBar";
import VerifyEmail from "@/pages/VerifyEmail";
import PolicyBumpModal from "@/components/PolicyBumpModal";
import CreditGraceAlert from "@/components/CreditGraceAlert";

// Sends the browser to another site, keeping the path (pages the current site doesn't serve).
function GoTo({ base }) {
  const { pathname, search, hash } = useLocation();
  useEffect(() => { window.location.replace(base + pathname + search + hash); }, [base, pathname, search, hash]);
  return null;
}

// play.productifynow.com home (2026-12-14): when the site is *opened* at "/", signed-in players go straight to the
// Gamezone app (/app); visitors see the landing page. Only on that first load (React Router's initial location has
// key "default"): clicking the logo or "Play" later shows the landing page, so nobody is locked inside /app (2026-12-15).
// With a saved sign-in we wait for /auth/me instead of flashing the landing page.
function PlayHome() {
  const { user, loading } = useAuth();
  const { search, key } = useLocation();
  const opened = key === "default";
  let saved = false;
  try { saved = !!localStorage.getItem("productify-token"); } catch { /* storage blocked: treat as signed out */ }
  if (opened && user) return <Navigate to={{ pathname: "/app", search }} replace />;
  if (opened && loading && saved) return <div className="loading-screen"><span /><p>Loading…</p></div>;
  return <Gamezone />;
}

// play.productifynow.com: Gamezone is the home page; sign-in, sessions, payments and the legal
// pages work here too; every other path is a main-site page.
const playRoutes = (
  <>
    <Route path="/" element={<PlayHome />} />
    <Route path="/gamezone" element={<Navigate to="/" replace />} />
    <Route path="/originals/studio" element={<ProtectedRoute><OriginalsStudio /></ProtectedRoute>} />
    <Route path="/originals/review" element={<ProtectedRoute><OriginalsReview /></ProtectedRoute>} />
    <Route path="/gamezone/select-host/:gameId" element={<ProtectedRoute><GameHostSelect /></ProtectedRoute>} />
    <Route path="/gamezone/session/:id" element={<ProtectedRoute><GameSession /></ProtectedRoute>} />
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<Register />} />
    <Route path="/verify-email" element={<VerifyEmail />} />
    {/* Gamezone app: "Start playing" opens this frame (sidebar); the landing page at "/" stays for visitors. */}
    <Route element={<GamezoneApp />}>
      <Route path="/app" element={<GzHome />} />
      <Route path="/play" element={<GzPlay />} />
      <Route path="/arcadia" element={<GzArcadia />} />
      <Route path="/sessions" element={<ProtectedRoute><GzSessions /></ProtectedRoute>} />
      <Route path="/help" element={<GzHelp />} />
      <Route path="/games" element={<GameGuides />} />
      <Route path="/games/:slug" element={<GameGuide />} />
      <Route path="/originals" element={<Originals />} />
      <Route path="/originals/all" element={<AllOriginals />} />
      <Route path="/originals/creators" element={<OriginalCreators />} />
      <Route path="/originals/creators/:slug" element={<OriginalCreator />} />
      <Route path="/originals/my-page" element={<ProtectedRoute><OriginalMyPage /></ProtectedRoute>} />
      <Route path="/originals/approvals" element={<ProtectedRoute><OriginalApprovals /></ProtectedRoute>} />
      <Route path="/originals/:slug" element={<OriginalGame />} />
      <Route path="/credits" element={<ProtectedRoute><CreditStore /></ProtectedRoute>} />
      <Route path="/usage" element={<ProtectedRoute><Usage /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
    </Route>
          <Route path="/arcadia-signin" element={<ProtectedRoute><ArcadiaSignIn /></ProtectedRoute>} />
    <Route path="/instances" element={<ProtectedRoute><MyInstances /></ProtectedRoute>} />
    <Route path="/instances/:id" element={<ProtectedRoute><InstanceDetail /></ProtectedRoute>} />
    <Route path="/payment/processing" element={<ProtectedRoute><PaymentProcessing /></ProtectedRoute>} />
    <Route path="/payment/success" element={<PaymentSuccess />} />
    <Route path="/payment/cancel" element={<PaymentCancel />} />
    <Route path="/legal/privacy" element={<PrivacyPolicy />} />
    <Route path="/legal/terms" element={<Terms />} />
    <Route path="/legal/refunds" element={<Refund />} />
    <Route path="/legal/cookies" element={<Cookies />} />
    <Route path="/legal/acceptable-use" element={<AcceptableUse />} />
    <Route path="/legal/delivery" element={<Delivery />} />
    <Route path="/legal/contact" element={<Contact />} />
    <Route path="*" element={<GoTo base={MAIN_URL} />} />
  </>
);

// Jugnu brings the news (happy for success, worried for errors).
const TOAST_ICONS = { success: <Jugnu mood="yay" size={2} />, error: <Jugnu mood="oops" size={2} /> };

export function AppRouter() {
  const location = useLocation();
  const inConsole = IS_PLAY ? isGamezoneAppPath(location.pathname) : isConsolePath(location.pathname) || isCreatorPath(location.pathname);
  // Every new page starts at the top (React Router would otherwise keep the old scroll position).
  // Links to a #section still jump to that section. Instant, not smooth, so pages don't slide.
  useEffect(() => {
    if (location.hash) return;
    const root = document.documentElement;
    const prev = root.style.scrollBehavior;
    const toTop = () => { root.style.scrollBehavior = "auto"; window.scrollTo(0, 0); };
    toTop(); // also cancels a smooth scroll still in progress from the previous page
    const raf = requestAnimationFrame(() => { toTop(); root.style.scrollBehavior = prev; }); // after the new page paints
    return () => { cancelAnimationFrame(raf); root.style.scrollBehavior = prev; };
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // small delay so react-helmet has set the new page title first
    const t = setTimeout(() => track("page_view"), 150);
    return () => clearTimeout(t);
  }, [location.pathname]);
  // Detect Emergent OAuth callback via URL fragment — must happen before other route logic
  if (location.hash?.includes("session_id=")) return <AuthCallback />;
  return (
    <div className="app-shell">
      {!inConsole && <Navbar />}
      <VerifyEmailBar />
      <main className="app-main">
        <Routes>
          {IS_PLAY ? playRoutes : (<>
          <Route path="/" element={<Home />} />
          <Route path="/rent-compute" element={<RentCompute />} />
          <Route path="/earn-with-hardware" element={<EarnWithHardware />} />
          <Route path="/waitlist" element={<Waitlist />} />
          <Route path="/apply" element={<Apply />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/security" element={<Security />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/about" element={<About />} />
          <Route path="/status" element={<Status />} />
          {/* Creator Studio dashboard (2026-12-15): same app frame as the GPU console. */}
          <Route element={<CreatorApp />}>
            <Route path="/creator-studio" element={<CsStudio />} />
            <Route path="/creator-studio/lab" element={<CsLab />} />
            <Route path="/creator-studio/generations" element={<CsOutputs key="all" />} />
            <Route path="/creator-studio/favourites" element={<CsOutputs initial="fav" key="fav" />} />
            <Route path="/creator-studio/elements" element={<CsElements />} />
            <Route path="/creator-studio/story" element={<CsStory />} />
            <Route path="/creator-studio/story/lore" element={<CsLore />} />
            <Route path="/creator-studio/lore" element={<Navigate to="/creator-studio/story/lore" replace />} />
            <Route path="/creator-studio/outputs" element={<Navigate to="/creator-studio/generations" replace />} />
          </Route>
          <Route path="/shop" element={market(<Shop />)} />
          <Route path="/gamezone" element={PLAY_URL ? <GoTo base={PLAY_URL} /> : <Gamezone />} />
          <Route path="/gamezone/select-host/:gameId" element={<ProtectedRoute><GameHostSelect /></ProtectedRoute>} />
          <Route path="/gamezone/session/:id" element={<ProtectedRoute><GameSession /></ProtectedRoute>} />
          <Route path="/rentals/reserve/:id" element={<ProtectedRoute><GpuRentalSpace /></ProtectedRoute>} />
          <Route path="/rental/reserve/:id" element={<ProtectedRoute><GpuRentalSpace /></ProtectedRoute>} />
          <Route path="/product/:id" element={market(<ProductDetail />)} />
          <Route path="/rental/:id" element={<RentalDetail />} />
          <Route path="/sell" element={market(<Sell />)} />
          <Route path="/cart" element={market(<Cart />)} />
          <Route path="/checkout" element={market(<ProtectedRoute><Checkout /></ProtectedRoute>)} />
          <Route path="/payment/processing" element={<ProtectedRoute><PaymentProcessing /></ProtectedRoute>} />
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/cancel" element={<PaymentCancel />} />
          <Route path="/login" element={<Login />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/register" element={<Register />} />
          <Route path="/arcadia-signin" element={<ProtectedRoute><ArcadiaSignIn /></ProtectedRoute>} />
          <Route path="/orders" element={market(<ProtectedRoute><Orders /></ProtectedRoute>)} />
          {/* GPU console: one app frame (sidebar) around the compute pages, same URLs as before. */}
          <Route element={<ComputeApp />}>
            <Route path="/compute" element={<ProtectedRoute><ComputeHome /></ProtectedRoute>} />
            <Route path="/rentals" element={<Rentals />} />
            <Route path="/instances" element={<ProtectedRoute><MyInstances /></ProtectedRoute>} />
            <Route path="/instances/:id" element={<ProtectedRoute><InstanceDetail /></ProtectedRoute>} />
            <Route path="/credits" element={<ProtectedRoute><CreditStore /></ProtectedRoute>} />
            <Route path="/usage" element={<ProtectedRoute><Usage /></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          </Route>
          <Route path="/dashboard" element={<ProtectedRoute><DashboardHome /></ProtectedRoute>} />
          <Route path="/seller/onboarding" element={<SellerOnboarding />} />
          <Route path="/become-seller" element={<SellerOnboarding />} />
          <Route path="/seller-studio" element={<ProtectedRoute><SellerDashboard /></ProtectedRoute>} />
          <Route path="/seller" element={<ProtectedRoute><SellerDashboard /></ProtectedRoute>} />
          <Route path="/studio" element={<ProtectedRoute><SellerDashboard /></ProtectedRoute>} />
          <Route path="/legal/privacy" element={<PrivacyPolicy />} />
          <Route path="/legal/terms" element={<Terms />} />
          <Route path="/legal/refunds" element={<Refund />} />
          <Route path="/legal/cookies" element={<Cookies />} />
          <Route path="/legal/acceptable-use" element={<AcceptableUse />} />
          <Route path="/legal/delivery" element={<Delivery />} />
          <Route path="/legal/contact" element={<Contact />} />
          <Route path="*" element={<NotFound />} />
          </>)}
        </Routes>
      </main>
      {!inConsole && <Footer />}
      <CookieBanner />
      <PolicyBumpModal />
      <CreditGraceAlert />
      <Toaster position="bottom-center" richColors closeButton icons={TOAST_ICONS} />
    </div>
  );
}

// Shared by the browser app and the build-time pre-render (scripts/prerender.mjs).
export function AppProviders({ children }) {
  return (
    <AuthProvider>
      <CreditsProvider><CartProvider>{children}</CartProvider></CreditsProvider>
    </AuthProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProviders>
        <AppRouter />
      </AppProviders>
    </BrowserRouter>
  );
}
