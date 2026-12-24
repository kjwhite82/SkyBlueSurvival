import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installErrorMonitor, reportError } from "./error-monitor";
import "./theme.css";

installErrorMonitor();

// Last-resort boundary: a render crash shows a plain fallback (and reports
// a sanitised event) instead of a blank page.
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  declare props: { children: ReactNode };
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) { reportError(error); }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", fontWeight: 500, color: "#fff", background: "#05182b", padding: "2rem", textAlign: "center" }}>
        <h1 style={{ fontFamily: "Archivo, 'Arial Narrow', system-ui, sans-serif", fontWeight: 900, textTransform: "uppercase", letterSpacing: "-0.02em" }}>Coventry City Survival Tracker</h1>
        <p>Something went wrong loading the tracker. Please refresh — the last good data is still on the server.</p>
      </main>
    );
  }
}

const queryClient = new QueryClient();
const rootEl = document.querySelector<HTMLElement>("[data-app-root]");
if (!rootEl) throw new Error("missing app root element");

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
