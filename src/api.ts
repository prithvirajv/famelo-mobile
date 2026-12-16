import type { AiSuggestion, ParsedBankRow } from "./bankStreamLogic";
import type { LinkedLink, LinkedMapping, LinkedOverview, RemoteAccount, SyncPayload } from "./linkedAccountsLogic";
import type { AssistantAction } from "./assistantLogic";import type { NoteUserShare, ReminderPhotoDraft, SharedNote, Document, DocumentFolder, DocumentsData, Household, HouseholdAccess, HouseholdState, PrivateData, User, WealthItemType } from "./types";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "https://familyloop.net").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// The household's version, learned from every load and save of its state. A save names the version it was based on, so the server can
// refuse it (409) when something else wrote first - another device, or the overnight bank sync that now applies new transactions on the
// server - instead of silently overwriting that work. Saves run one at a time so each carries the version the previous one produced.
let stateVersion: number | null = null;
let saveChain: Promise<unknown> = Promise.resolve();
// A person deliberately removing a ledger entry (deleting it, moving it to Transfers, splitting it entirely with friends, Clean up) says so, so the
// server does not take the save for an out-of-date screen dropping bank-imported entries. The allowance stays open for a few seconds.
let allowRemovalUntil = 0;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...options.headers }
  });
  const body = await response.json().catch(() => ({}));
  if (path === "/api/state" && response.ok) {
    const version = response.headers.get("x-state-version");
    if (version !== null && /^\d+$/.test(version)) stateVersion = Number(version);
  }
  if (!response.ok) {
    // The server caps ordinary JSON bodies at 1 MB and replies with a non-JSON error page, which would otherwise surface as a
    // meaningless "Request failed" - and the whole household state is saved in one request, so this is the one that matters.
    if (response.status === 413) throw new ApiError("That is too much data to save - household data is limited to about 4 MB. Remove some old items (for example unreviewed Bank stream rows) and try again.", 413);
    throw new ApiError(body.error || "Request failed", response.status);
  }
  return body as T;
}

export const api = {
  session: () => request<{ authenticated: boolean; user: User | null }>("/api/session"),
  signIn: (email: string, password: string) => request<{ user: User }>("/api/auth/signin", {
    method: "POST", body: JSON.stringify({ email, password })
  }),
  demo: () => request<{ user: User }>("/api/auth/demo", { method: "POST" }),
  signOut: () => request<{ ok: boolean }>("/api/auth/signout", { method: "POST" }),
  households: () => request<Household[]>("/api/households"),
  householdAccess: () => request<HouseholdAccess>("/api/households/access"),
  selectHousehold: (householdId: string) => request<{ ok: boolean }>("/api/households/select", {
    method: "POST", body: JSON.stringify({ householdId })
  }),
  state: () => request<HouseholdState>("/api/state"),
  allowNextShrink: () => { allowRemovalUntil = Date.now() + 10000; },
  saveState: (state: HouseholdState) => {
    const allowShrink = Date.now() < allowRemovalUntil;
    const send = () => request<{ ok: boolean }>("/api/state", {
      method: "PUT", body: JSON.stringify(state), headers: { ...(stateVersion !== null ? { "X-Base-Version": String(stateVersion) } : {}), ...(allowShrink ? { "X-Allow-Shrink": "1" } : {}) }
    });
    const result = saveChain.then(send, send) as Promise<{ ok: boolean }>;
    saveChain = result.catch(() => undefined);
    return result;
  },
  // Whether the household was written by someone else since this app last loaded or saved it.
  stateChanged: async (): Promise<boolean> => {
    if (stateVersion === null) return false;
    const { version } = await request<{ version: number }>("/api/state/version");
    return version !== stateVersion;
  },
  registerPushDevice: (token: string, platform: string) => request<{ ok: boolean }>("/api/push-devices", {
    method: "POST", body: JSON.stringify({ token, platform })
  }),
  inviteFriend: (name: string, email: string, inviterName: string) => request<{ ok: boolean; email: unknown }>("/api/friends/invite", {
    method: "POST", body: JSON.stringify({ name, email, inviterName })
  }),
  privateData: () => request<PrivateData>("/api/private-data"),
  saveJournal: (journal: PrivateData["journal"]) => request<{ ok: boolean }>("/api/private-data/journal", {
    method: "PUT", body: JSON.stringify(journal)
  }),
  savePlans: (plans: PrivateData["plans"]) => request<{ ok: boolean }>("/api/private-data/plans", {
    method: "PUT", body: JSON.stringify(plans)
  }),
  documents: () => request<DocumentsData>("/api/documents"),
  createDocumentFolder: (name: string, parentId: string | null) => request<DocumentFolder>("/api/documents/folders", {
    method: "POST", body: JSON.stringify({ name, parentId })
  }),
  deleteDocumentFolder: (folderId: string) => request<{ ok: boolean }>(`/api/documents/folders/${folderId}`, { method: "DELETE" }),
  updateDocumentFolder: (folderId: string, patch: { name?: string; parentId?: string | null; wealthItemType?: WealthItemType | null; wealthItemId?: string | null }) =>
    request<DocumentFolder>(`/api/documents/folders/${folderId}`, { method: "PATCH", body: JSON.stringify(patch) }),
  requestDocumentUploadUrl: (params: { name: string; contentType: string; sizeBytes: number; folderId: string | null; noteId?: string | null }) =>
    request<{ documentId: string; uploadUrl: string; expiresAt: number }>("/api/documents/upload-url", {
      method: "POST", body: JSON.stringify(params)
    }),
  confirmDocumentUpload: (documentId: string) => request<Document>(`/api/documents/${documentId}/confirm`, { method: "POST" }),
  documentDownloadUrl: (documentId: string) => request<{ url: string; expiresAt: number }>(`/api/documents/${documentId}/download-url`),
  updateDocument: (documentId: string, patch: { name?: string; description?: string; folderId?: string | null; noteId?: string | null; wealthItemType?: WealthItemType | null; wealthItemId?: string | null; expiryDate?: string | null }) =>
    request<Document>(`/api/documents/${documentId}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteDocument: (documentId: string) => request<{ ok: boolean }>(`/api/documents/${documentId}`, { method: "DELETE" }),
  reminderFromImage: (imageBase64: string, mimeType: string) => request<ReminderPhotoDraft>("/api/calendar/reminder-from-image", {
    method: "POST", body: JSON.stringify({ imageBase64, mimeType })
  }),
  parseBankStatementPdf: (fileBase64: string) => request<{ rows: ParsedBankRow[]; accountHint: string }>("/api/bank-statement/parse-pdf", { method: "POST", body: JSON.stringify({ fileBase64 }) }),
  // AI fallbacks for a bank-stream row with no history match; each returns null when nothing is a confident match.
  suggestTransactionSubcategory: (payee: string, lines: Array<{ id: string; label: string }>, examples: Array<{ payee: string; lineId: string; accountId: string }> = []) => request<{ lineId: string | null }>("/api/transactions/suggest-subcategory", { method: "POST", body: JSON.stringify({ payee, lines, examples }) }),
  suggestTransactionAccount: (payee: string, accounts: Array<{ id: string; label: string }>, examples: Array<{ payee: string; accountId: string }> = []) => request<{ accountId: string | null }>("/api/transactions/suggest-account", { method: "POST", body: JSON.stringify({ payee, accounts, examples }) }),
  // One AI call for a whole chunk of imported rows; the server validates every id it returns (rows <= 60 per call).
  suggestTransactionBatch: (rows: Array<{ id: string; payee: string; amount: number; date: string }>, lines: Array<{ id: string; label: string }>, accounts: Array<{ id: string; label: string }>, tags: string[] = [], examples: Array<{ payee: string; lineId: string; accountId: string }> = []) =>
    request<{ results: AiSuggestion[] }>("/api/transactions/suggest-batch", { method: "POST", body: JSON.stringify({ rows, lines, accounts, tags, examples }) }),
  fxRates: () => request<{ base: string; rates: Record<string, number>; date: string }>("/api/fx-rates"),
  // Note sharing: a one-off email, a public no-login link, or a specific FamilyLoop login (all live-resolved by the server).
  shareNoteByEmail: (body: { to: string; title: string; body: string; message: string; noteId: string; checklist: Array<{ text: string; done: boolean }> }) =>
    request<{ ok: boolean; url: string }>("/api/notes/share", { method: "POST", body: JSON.stringify(body) }),
  createNoteShareLink: (noteId: string) => request<{ ok: boolean; url: string }>("/api/notes/share-link", { method: "POST", body: JSON.stringify({ noteId }) }),
  removeNoteShareLink: (noteId: string) => request<{ ok: boolean }>("/api/notes/share-link", { method: "DELETE", body: JSON.stringify({ noteId }) }),
  noteUserShares: (noteId: string) => request<{ shares: NoteUserShare[] }>(`/api/notes/${encodeURIComponent(noteId)}/shares`),
  shareNoteWithUser: (noteId: string, email: string) => request<{ ok: boolean; shares: NoteUserShare[] }>("/api/notes/share-user", { method: "POST", body: JSON.stringify({ noteId, email }) }),
  removeNoteUserShare: (noteId: string, sharedWithUserId: string) => request<{ ok: boolean; shares: NoteUserShare[] }>("/api/notes/share-user", { method: "DELETE", body: JSON.stringify({ noteId, sharedWithUserId }) }),
  sharedWithMe: () => request<{ notes: SharedNote[] }>("/api/notes/shared-with-me"),
  toggleSharedNoteItem: (shareId: string, itemId: string, done: boolean) => request<{ ok: boolean }>(`/api/notes/shared-with-me/${encodeURIComponent(shareId)}/toggle`, { method: "POST", body: JSON.stringify({ itemId, done }) }),
  addSharedNoteItem: (shareId: string, text: string) => request<{ ok: boolean }>(`/api/notes/shared-with-me/${encodeURIComponent(shareId)}/items`, { method: "POST", body: JSON.stringify({ text }) }),
  deleteSharedNoteItem: (shareId: string, itemId: string) => request<{ ok: boolean }>(`/api/notes/shared-with-me/${encodeURIComponent(shareId)}/items/${encodeURIComponent(itemId)}`, { method: "DELETE" }),
  stockQuote: (symbol: string) => request<{ symbol: string; price: number }>(`/api/stock-quote?symbol=${encodeURIComponent(symbol)}`),
  assistantPlan: (requestText: string, context: unknown, facts = "") => request<{ say: string; answer?: string; clarify: string; actions: AssistantAction[] }>("/api/assistant/plan", { method: "POST", body: JSON.stringify({ request: requestText, context, facts }) }),
  homeBriefing: (context: string) => request<{ briefing: { headline: string; points: string[]; tip: string } }>("/api/home/briefing", { method: "POST", body: JSON.stringify({ context }) }),
  receiptsList: () => request<{ receipts: Array<{ id: string; merchant: string; date?: string; total?: number | null; itemCount?: number; status?: string; source?: string; createdAt?: string }> }>("/api/receipts"),
  receiptsWithItems: () => request<{ receipts: Array<{ id: string; merchant: string; date?: string; createdAt?: string; items?: Array<{ name: string; product?: string; qty: number; unit: string; amount: number; discount?: number; returned?: boolean }> }> }>("/api/receipts?items=1"),
  journalReflection: (context: string) => request<{ message: string }>("/api/journal/reflection", { method: "POST", body: JSON.stringify({ context }) }),
  // Profile and household sharing (web's Profile and Sharing pages).
  updateProfile: (patch: { name?: string; currentPassword?: string; newPassword?: string }) => request<User>("/api/auth/me", { method: "PATCH", body: JSON.stringify(patch) }),
  resendVerification: () => request<{ message?: string }>("/api/auth/verify-email/resend", { method: "POST", body: "{}" }),
  inviteMember: (body: { name: string; email: string; role: string; scopes: string[] }) =>
    request<{ invitation?: { name: string; email: string; role: string; inviteCode?: string; householdName?: string }; invitations?: Array<{ name: string; email: string; role: string; inviteCode?: string; householdName?: string }>; email: { queued?: boolean; preview?: boolean } }>("/api/households/invitations", { method: "POST", body: JSON.stringify(body) }),
  setMemberAccessLevel: (email: string, accessLevel: "edit" | "view") => request<{ ok?: boolean }>("/api/households/access", { method: "PATCH", body: JSON.stringify({ email, accessLevel }) }),
  revokeMemberAccess: (email: string) => request<{ ok?: boolean; email: { queued?: boolean; preview?: boolean } }>("/api/households/access", { method: "DELETE", body: JSON.stringify({ email }) }),
  // Linked accounts (SimpleFIN Bridge / SnapTrade): the server fetches and normalizes, the app applies the result to household state.
  linkedAccounts: () => request<LinkedOverview>("/api/linked-accounts"),
  linkSimplefin: (setupToken: string, label: string) => request<{ link: LinkedLink }>("/api/linked-accounts/simplefin", { method: "POST", body: JSON.stringify({ setupToken, label }) }),
  linkSnaptrade: (label: string, redirectUrl: string) => request<{ link: LinkedLink; portalUrl: string }>("/api/linked-accounts/snaptrade", { method: "POST", body: JSON.stringify({ label, redirectUrl }) }),
  linkedPortal: (id: string, redirectUrl: string) => request<{ portalUrl: string }>(`/api/linked-accounts/${id}/portal`, { method: "POST", body: JSON.stringify({ redirectUrl }) }),
  linkedRemoteAccounts: (id: string) => request<{ accounts: RemoteAccount[] }>(`/api/linked-accounts/${id}/remote-accounts`),
  setLinkedMappings: (id: string, mappings: Record<string, LinkedMapping>) => request<{ link: LinkedLink; addedRemoteIds?: string[] }>(`/api/linked-accounts/${id}/mappings`, { method: "PUT", body: JSON.stringify({ mappings }) }),
  // sinceDate (YYYY-MM-DD) asks for an explicit history import instead of "since the last sync".
  syncLinkedAccount: (id: string, sinceDate?: string, accountIds: string[] = []) => request<SyncPayload>(`/api/linked-accounts/${id}/sync`, { method: "POST", body: JSON.stringify({ ...(sinceDate ? { sinceDate } : {}), ...(accountIds.length ? { accountIds } : {}) }) }),
  // Tells the server a sync's result is saved, so it can drop what it had staged (it keeps it until then, so a failed save loses nothing).
  ackLinkedSync: (id: string, stagedAt: string, discard = false) => request<{ ok: boolean }>(`/api/linked-accounts/${id}/ack`, { method: "POST", body: JSON.stringify({ stagedAt, ...(discard ? { discard: true } : {}) }) }),
  removeLinkedAccount: (id: string) => request<{ ok: boolean }>(`/api/linked-accounts/${id}`, { method: "DELETE" }),
  copyDocument: (documentId: string) => request<Document>(`/api/documents/${documentId}/copy`, { method: "POST" }),
  openDocument: (documentId: string) => request<Document>(`/api/documents/${documentId}/open`, { method: "POST" })
};
