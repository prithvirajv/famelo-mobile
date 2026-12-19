// Saving without a connection: when a save fails because the phone could not reach the server at all (no signal, airplane mode, a timeout), the
// change stays on screen and is sent again later instead of showing a scary error and relying on the next edit. A reply from the server (even an
// error) is never "offline": it is shown as before, and a 409 still reloads the server's version.

export type SaveFailure = "offline" | "server";

// An ApiError carries an HTTP status; anything else thrown by fetch (TypeError "Network request failed", AbortError) means the server was not reached.
export function classifySaveFailure(cause: unknown): SaveFailure {
  const status = (cause as { status?: unknown } | null)?.status;
  return typeof status === "number" ? "server" : "offline";
}

export const WAITING_TO_SAVE_MESSAGE = "No connection: your changes are kept on this phone and will be saved when you are back online.";

// How long to wait before the next attempt: 5s, 10s, 20s, then every 30s while the app is open.
export function retryDelayMs(attempt: number): number {
  return Math.min(30000, 5000 * 2 ** Math.max(0, Math.min(attempt, 3)));
}
