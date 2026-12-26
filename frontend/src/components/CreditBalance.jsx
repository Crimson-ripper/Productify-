import { Link } from "react-router-dom";
import { Wallet } from "lucide-react";
import { money } from "@/lib/api";
import { useCredits } from "@/contexts/CreditsContext";
import { useAuth } from "@/contexts/AuthContext";

// The renter's compute credit balance (1 credit = US$1). Running instances are charged when they stop.
export default function CreditBalance() {
  const { user } = useAuth() || {};
  const { live: credits, running } = useCredits();

  if (!user?.id || credits == null) return null;
  return (
    <div className="credit-balance" data-testid="credit-balance">
      <Wallet size={16} aria-hidden="true" />
      <span>Credit balance</span>
      <b>{money(credits)}</b>
      <small>{running ? "Updates live while your machine runs." : "Running machines are charged by the second."}</small>
      <Link to="/credits">Add credits</Link> <Link to="/usage">Usage</Link>
    </div>
  );
}
