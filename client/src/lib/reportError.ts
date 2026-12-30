/**
 * Sends page errors to the portal's error log (Admin -> Error Log).
 * Never throws, never sends the query string, and reports each fault once
 * per page load.
 */
const sent = new Set<string>();
const MAX_PER_LOAD = 20;

export function reportError(error: unknown, context?: string): void {
  try {
    if (import.meta.env.DEV) return;
    const err = error instanceof Error ? error : null;
    const text = err?.message || (typeof error === "string" ? error : "Unknown error");
    const message = (context ? `${context}: ${text}` : text).slice(0, 1000);
    if (sent.has(message) || sent.size >= MAX_PER_LOAD) return;
    sent.add(message);
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      keepalive: true,
      body: JSON.stringify({
        page: window.location.pathname.slice(0, 300),
        message,
        detail: [err?.stack?.slice(0, 5000), navigator.userAgent.slice(0, 300)].filter(Boolean).join("\n"),
      }),
    }).catch(() => {});
  } catch {
    // Reporting must never cause a second error.
  }
}

export function installErrorReporting(): void {
  window.addEventListener("error", event => reportError(event.error ?? event.message));
  window.addEventListener("unhandledrejection", event => reportError(event.reason, "Unhandled promise"));
}
