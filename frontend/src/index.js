import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import "@/index.css";
import App from "@/App";
import { initAnalytics } from "@/lib/analytics";
import { captureAttribution } from "@/lib/attribution";
import { THEME_A } from "@/lib/features";

// Redesign option A: light theme for the main site (styles are scoped to html.theme-a).
if (THEME_A) {
  document.documentElement.classList.add("theme-a");
  import("@/theme-a.css");
}

captureAttribution();
initAnalytics();

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } },
});

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </HelmetProvider>
  </React.StrictMode>,
);
