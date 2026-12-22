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
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { reportError(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ fontFamily: "system-ui, sans-serif", color: "#fff", background: "#05182b", padding: "2rem", textAlign: "center" }}>
        <h1>Coventry City Survival Tracker</h1>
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
