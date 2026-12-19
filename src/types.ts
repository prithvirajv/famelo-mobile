export type User = { id: string; email: string; name: string; isAdmin: boolean; emailVerified?: boolean };
export type Household = { id: string; name: string; role: string; country: string; currency: string; selected: boolean };
export type RecurringBudgetBill = { enabled: boolean; amount: number; frequency: "monthly" | "quarterly" | "yearly"; dueDate: string };
export type BudgetLine = {
  id: string; name: string; planned: number; dueDay?: number | null; recurringBill?: RecurringBudgetBill; notABill?: boolean;
  // Not edited on mobile yet, but preserved untouched on every save (all edits spread the existing line).
  ownerId?: string | null; rolloverEnabled?: boolean; rolloverAmount?: number;
};
export type BudgetCategory = { name: string; color: string; lines: BudgetLine[] };
export type TransactionSplit = { lineId: string; amount: number };
export type Transaction = {
  date: string; payee: string; lineId: string; amount: number; memo?: string; tags?: string[];
  accountId?: string; orderNumber?: string; splits?: TransactionSplit[]; categoryName?: string; subcategoryName?: string;
  // Id of the linked-account feed row this came from ("sf:<account>:<transaction>"), used to never import it twice.
  externalId?: string;
  // Money moved inside an investment account (web marks it): never counted as spending.
  notSpending?: boolean; recurringId?: string;
  // Set when FamilyLoop tagged the charge for the Tax sheet by itself (web, receipts, overnight bank sync); the Home review card lists it until confirmed.
  autoTax?: { tags: string[]; at: string; confirmed?: boolean };
};
export type ReminderRecurrence = "once" | "weekly" | "monthly" | "yearly";
// recurrence/completedBy only apply to type: "reminder" events (matches web's app.js) - a
// completed recurring reminder self-advances to its next due date and clears completedBy
// (see advanceReminderDate in calendarLogic.ts), rather than tracking per-occurrence history.
export type EventAssignee = { key: string; name: string; email: string };
// dateTime/notifyAt/reminderAt/location/assignees are what web writes on a reminder; the server only
// sends a push/email for an event that has notifyAt, and web upgrades owner-only events (the shape
// mobile's own add form still writes) to assignees lazily. Mobile preserves them untouched on edit.
export type CalendarEvent = {
  id?: string; date: string; title: string; type: string; owner?: string; ownerName?: string;
  recurrence?: ReminderRecurrence; completedBy?: string[];
  dateTime?: string; notifyAt?: string; reminderAt?: string; location?: string; annual?: boolean; assignees?: EventAssignee[];
  monthDay?: string; reminderDays?: number; subscriptionKey?: string;
  // Birthdays/anniversaries: { "YYYY": [keys of who has wished them this year] } (web's shape).
  wishedBy?: Record<string, string[]>;
};
// One row parsed from an .ics or .csv file, in the flat shape web's importer uses for both formats.
export type CalendarImportDraft = {
  kind: "event" | "chore"; type: string; title: string; date: string; time: string; recurrence: string;
  endDate: string; location: string; assigneeKeys: string[]; reminderDays?: number;
};
// What POST /api/calendar/reminder-from-image extracts from a photo; every field may be blank.
export type ReminderPhotoDraft = { title: string; date: string; time: string; location: string };
export type ChoreRecurrence = "once" | "weekly" | "biweekly" | "triweekly" | "monthly" | "every3months" | "every4months" | "every6months" | "yearly";
// completedBy is a map { "YYYY-MM-DD": [assignee keys] } (web's shape). Fields beyond the first group are
// written by web and preserved untouched on every mobile edit (all edits spread the existing chore).
export type Chore = {
  // Allowance (web): earned by each assignee every time they mark the chore done.
  reward?: number;
  id?: string; title: string; assignee: string; assigneeName?: string; cadence: string; nextDue: string; startDate?: string;
  recurrence?: ChoreRecurrence; completedBy?: Record<string, string[]>;
  endDate?: string; time?: string; location?: string; assignees?: EventAssignee[]; notifyAt?: string;
};
export type NoteItem = { id: string; text: string; done: boolean; parentId?: string };
// labels/reminder/billLineId/showChecklist/trashedAt are written by web too; a note created on mobile before they existed simply
// lacks them. reminder is "YYYY-MM-DDTHH:MM" (device-local) and reminderAt the same instant as ISO - the server notifies off reminderAt.
export type Note = {
  id: string; title: string; body: string; checklist: NoteItem[]; pinned: boolean; archived: boolean; trashed: boolean; color: string; createdAt?: string;
  labels?: string[]; reminder?: string; reminderAt?: string; billLineId?: string | null; showChecklist?: boolean; buyingList?: boolean; trashedAt?: string; updatedAt?: string;
};
export type Recipe = { id: string; name: string; ingredients: string[]; calories: number; protein: number };
export type HouseholdAccess = { canManage: boolean; members: Array<{ name: string; email: string; role: string; status: string; isOwner: boolean; accessLevel?: "edit" | "view" }> };
export type PlannedMeal = { month?: string; week?: number; day: string; slot?: string; meal: string; recipeId?: string; servings: number };
// Holding-only fields (symbol/shares/price/costBasis/groupId/groupName/holdingType) only apply
// when assetClass is "stock" or "retirement" - see isHoldingAssetClass in the web app's
// lib/shared-logic.js. A legacy holding may have shares/price unset (flat `value` only) - assetValue()
// must fall back to `value` in that case, not assume shares/price are always present.
export type WealthAsset = {
  id?: string; name: string; value: number; assetClass?: "other" | "cash" | "property" | "retirement" | "stock";
  symbol?: string; shares?: number; price?: number; costBasis?: number;
  groupId?: string; groupName?: string; holdingType?: "stock" | "fund" | "cash";
  // Set on holdings/cash created by a SnapTrade link: "<linkId>:<remoteAccountId>" (+ ":cash"), so a sync updates them in place.
  linkedTo?: string;
};
// priceLastUpdated: when each holdings group's live prices were last refreshed, keyed by group id (ISO time).
export type NetWorth = { assets: WealthAsset[]; liabilities: WealthLiability[]; priceLastUpdated?: Record<string, string> };
export type WealthLiability = { id?: string; name: string; value: number };
export type DebtPayment = { id?: string; date: string; amount: number; interest: number; principal: number; extra: number; balance?: number };
export type Debt = {
  id?: string; name: string; balance: number; rate: number; minimum: number; termMonths?: number;
  // assetId: informational "secured by" link (e.g. mortgage -> house). lineId: auto-EMI-from-Ledger
  // link to a budget subcategory; appliedPaymentSignatures dedupes which Ledger transactions have
  // already been applied as a payment (format "date|amount") so relinking never double-counts.
  assetId?: string; lineId?: string; appliedPaymentSignatures?: string[]; payments?: DebtPayment[];
};
// Web stores { enabled: false } with no mode when auto-contribute is switched off.
export type SinkingFundAutoContribute = { enabled: boolean; mode?: "roundup" | "percent"; percent?: number };
export type SinkingFund = {
  name: string; target: number; saved: number; targetDate: string;
  autoContribute?: SinkingFundAutoContribute;
  // Watermarks preventing the same roundup/payday from being credited twice.
  roundupProcessedCount?: number; percentProcessedOccurrenceIds?: string[];
};
export type IouDirection = "i_owe" | "owed_to_me";
export type Iou = {
  id: string; person: string; amount: number; direction: IouDirection; reason: string; date: string;
  accountId: string; settled: boolean; settledDate: string; receiptDocumentId?: string;
};
export type Friend = { id: string; name: string; email: string; invitedAt: string };
export type AccountType = "checking" | "savings" | "cash" | "investment" | "credit_card" | "other";
export type Account = {
  id: string; name: string; type: AccountType; openingBalance: number;
  netWorthAssetId: string; netWorthLiabilityId: string; createdAt: string;
  // An Investment account that holds its own stocks/funds: the id of the holdings group inside it. Its balance is the holdings plus its cash.
  holdingsGroupId?: string;
  // A closed account still allows backdated entries (on/before closedAt) but blocks any new
  // transaction/paycheck-deposit/transfer dated after it - see accountAllowsDate in the web app.
  closedAt?: string;
  // For a bank-fed account: the date its records are complete from (earlier history has to come from a statement). Shown as a small tag.
  syncedFrom?: string;
  // The date the bank's data for this account runs through (the bank's own balance date), and when it was last pulled.
  syncedThrough?: string; lastSyncedAt?: string;
  // Credit cards: the day of the month the payment is due, and the statement amount typed for one due date.
  dueDay?: number; statement?: { amount: number; dueDate: string };
};
export type Transfer = { id?: string; fromAccountId: string; toAccountId: string; amount: number; date: string; memo?: string; sourceIds?: string[] };
export type PaycheckRecurrence = "once" | "bonus" | "weekly" | "biweekly" | "monthly";
export type Paycheck = {
  id: string; date: string; name: string; amount: number; recurrence: PaycheckRecurrence;
  endDate?: string; assignedLineIds: string[]; depositAccountId?: string;
  // Taken out of the payslip before the bank and paid into another account (401(k), ESPP): each pay date from "since" adds the amount there.
  contributions?: Array<{ id: string; accountId: string; amount: number; since: string }>;
  // Self-healing materialization watermark (see ensurePaycheckOccurrencesGenerated on web) - not
  // meant to be hand-edited by the client, just preserved on save.
  generatedThroughDate?: string; generatedRecurrence?: string; generatedAnchorDate?: string; generatedEndDate?: string;
  // Set when the paycheck was recorded automatically from a steady salary in a linked account's deposits (see salaryLogic.ts); holds what was
  // folded into it so Undo can put it back.
  autoDetected?: { key: string; accountId: string; detectedAt: string; acknowledged: boolean; removed: Transaction[]; dismissed: InboxDraft[]; pendingAmount?: number };
  // Payers (depositPayerKey) the household taught by removing one of their deposits as "this is my paycheck"; later deposits from them are held.
  depositPayeeKeys?: string[];
};
// Materialized, individually editable/deletable real pay dates for a recurring paycheck - one row
// per actual payday, generated on demand server/web-side (not part of the seeded default state, so
// it may be absent entirely on a household that has never opened the Paychecks page).
export type PaycheckOccurrence = { id: string; seriesId: string; date: string; amount: number; depositAccountId?: string };
export type RecurringExpense = {
  id: string; payee: string; amount: number; lineId: string; accountId?: string;
  recurrence: "weekly" | "biweekly" | "monthly"; anchorDate: string; endDate?: string; postedDates: string[];
};
export type BudgetHistoryEntry = { month: string; income: number; categories: BudgetCategory[] };
export type DecisionComment = { id: string; text: string; authorKey: string; authorName: string };
// Attachments are stored inline as data URLs on web (5 max, 5MB each) rather than through Documents, because
// decisions sync across a user's households while documents are per-household. Mobile doesn't show or add
// them yet, but every edit spreads the existing decision so they are preserved untouched.
// New attachments are Documents rows referenced by documentId; older ones carry the file inline as a dataUrl (web moves those
// to storage the first time its Decisions page is opened). Mobile preserves both and only ever creates the documentId form.
export type DecisionAttachment = { id: string; name: string; contentType: string; sizeBytes: number; documentId?: string; dataUrl?: string; createdAt: string };
export type Decision = {
  id: string; title: string; notes: string; status: "open" | "decided"; outcome: string; decidedAt: string;
  pros: DecisionComment[]; cons: DecisionComment[]; createdAt: string; attachments?: DecisionAttachment[];
};
// An unreviewed bank-stream row waiting to be accepted into the ledger (positive amount = spend, negative = money
// in, regardless of account type). The flag fields record what the importer detected; match results (duplicate,
// refund, transfer) are recomputed live and never trusted from storage - web does the same.
export type InboxDraft = {
  id?: string; payee?: string; amount?: number; date?: string; lineId: string; accountId?: string; orderNumber?: string; tags?: string[]; externalId?: string;
  isDeposit?: boolean; isPayment?: boolean; isPending?: boolean; historyMatch?: boolean; accountHistoryMatch?: boolean; recurringId?: string;
  // Where the category came from; only trustworthy sources are ever auto-added to the ledger after an import.
  lineSource?: "refund" | "rule" | "history" | "ai-high" | "ai-low" | "manual" | "";
};
export type HouseholdState = {
  household: { name: string; country: string; currency: string; activity?: string[]; members?: Array<{ name: string; email: string; role: string }>; sharedScopes?: string[]; inviteCode?: string };
  budget: { month: string; income: number; categories: BudgetCategory[]; taxonomyUnified?: boolean; monthPreferenceSet?: boolean; dismissedReminders?: Record<string, string[]>; carryChecked?: Record<string, boolean> };
  // One frozen snapshot per past month, taken when switching months, since budget.categories became a
  // single taxonomy shared across every month (only line.planned still varies per month) - see
  // "categories/subcategories became a shared taxonomy" in the web app's git history.
  budgetHistory: BudgetHistoryEntry[];
  transactions: Transaction[];
  paychecks: Paycheck[];
  onboarding?: { dismissed: boolean };
  // The "Get set up" list on Home: hidden for good once dismissed (shared with the web).
  setupChecklist?: { dismissed: boolean };
  // externalIds of linked-account rows already turned into drafts (capped), so a re-sync never imports one twice.
  linkedImportedIds?: string[];
  // Months a bank did not return for a history import, left out on purpose; each stays until the person says they imported it from a statement.
  historyGapNotices?: Array<{ id: string; accountId: string; accountName: string; fromMonth: string; toMonth: string; oldestReturned: string; createdAt: string }>;
  // false when the household turned off the overnight apply of linked-account transactions (on when absent).
  linkedAutoApply?: boolean;
  // "<accountId>|<payer key>" of salaries the household undid, so they are not detected again.
  salaryDetectionIgnored?: string[];
  paycheckOccurrences?: PaycheckOccurrence[];
  recurringExpenses: RecurringExpense[];
  calendar: { events: CalendarEvent[]; chores: Chore[]; allowancePaid?: Record<string, string> };
  notes: { entries: Note[] };
  decisions: Decision[];
  meals: { recipes: Recipe[]; plannedWeek: PlannedMeal[]; savedWeeks?: string[]; nutritionGoals?: { calories: number; protein: number }; selectedWeekByMonth?: Record<string, number>; feedback?: string; groceryEstimate?: number };
  // forecast, cashOutlook and hiddenRepeating are the choices behind Forecast and the cash outlook, shared with web.
  goals?: { sinkingFunds?: SinkingFund[]; debts?: Debt[]; netWorth?: NetWorth; forecast?: unknown; reviewedCharges?: string[]; monthEndSeen?: string[]; dismissedBillSuggestions?: string[]; dismissedTaxTags?: string[]; dismissedBillDrift?: string[]; cashOutlook?: { floor?: number; everyday?: boolean; savings?: boolean }; hiddenRepeating?: string[] };
  ious: Iou[];
  friends?: Friend[];
  accounts: Account[];
  transfers: Transfer[];
  transactionInboxDrafts?: InboxDraft[];
  // Ids of bank-stream rows already accepted or dismissed (web keeps them so a row can't reappear).
  transactionInboxDone?: string[];
  // { normalized payee: lineId } - "always categorize this payee this way".
  transactionCategorizationRules?: Record<string, string>;
  transactionCategorizationRuleLabels?: Record<string, string>;
  // Date/amount/direction/payee of rows deleted from the Ledger or skipped in Bank stream, so importing the same statement again leaves them out.
  removedRowSignatures?: string[];
  // Why rows were removed, kept as rules for the payee (see removalRules in bankStreamLogic.ts), and the reasons the household typed itself.
  removalRules?: RemovalRule[];
  removalReasons?: string[];
};

// A payee's rule from a removed row: next time a row like it arrives it is held in Bank stream ("hold") or left out ("skip").
export type RemovalRule = { id: string; keys: string[]; direction: "in" | "out"; reason: string; effect: "hold" | "skip"; payee: string; count: number; at: string };

export type JournalPhoto = { id: string; dataUrl: string; createdAt: string };
export type JournalEntry = {
  id: string; entryDate: string; title: string; body: string; mood: string; tags: string[];
  photos: JournalPhoto[]; createdAt: string; updatedAt: string; gratitude?: string; starred?: boolean;
};
export type PlanBucket = "daily" | "weekly" | "monthly";
export type PlanRecurrence = "none" | "daily" | "weekdays" | "weekly" | "monthly";
export type PlanSubtask = { id: string; text: string; done: boolean };
export type PlanTask = {
  id: string; title: string; notes: string; bucket: PlanBucket; anchorDate: string; createdAt: string;
  subtasks?: PlanSubtask[];
  // Weekly/monthly tasks use this plain boolean; daily tasks use completedDates instead (see below).
  done?: boolean;
  // Weekly/monthly-only: links this task to a savings goal (state.goals.sinkingFunds[].name) -
  // daily tasks don't get this on web either.
  goalName?: string;
  // Daily-bucket-only fields:
  startTime?: string; durationMinutes?: number; recurrence?: PlanRecurrence; completedDates?: string[];
};
// An independent log entry of what actually happened on a given day, optionally
// linking to zero, one, or several planned tasks it relates to.
export type ActualLog = { id: string; startTime: string; endTime: string; note: string; linkedTaskIds: string[] };
export type PrivateData = { journal: { entries: JournalEntry[] }; plans: { tasks: PlanTask[]; actualLogs?: Record<string, ActualLog[]>; expiryReminders?: boolean; overspendAlert?: boolean; billReminders?: boolean; oddChargeAlerts?: boolean; weeklyDigest?: boolean; alertChannels?: Record<string, { email?: boolean; phone?: boolean }>; uiPrefs?: Record<string, string> } };

export type DocumentStatus = "pending" | "ready";
export type WealthItemType = "asset" | "liability";
export type DocumentFolder = {
  id: string; householdId: string; parentId: string | null; name: string;
  wealthItemType: WealthItemType | null; wealthItemId: string | null; createdAt: string;
};
export type Document = {
  id: string; householdId: string; uploadedBy: string; folderId: string | null; noteId: string | null;
  wealthItemType: WealthItemType | null; wealthItemId: string | null;
  name: string; description: string; contentType: string; sizeBytes: number | null;
  status: DocumentStatus; createdAt: string; updatedAt: string;
  // Set by POST /api/documents/:id/open, distinct from the download-url fetch that also runs in
  // the background to rasterize thumbnails - only an explicit Open/Download click counts, matching
  // Google Drive's "You opened" semantics (see app.js's comment on the same endpoint).
  lastOpenedBy?: string | null; lastOpenedByName?: string | null; lastOpenedAt?: string | null;
  expiryDate?: string | null;
};
export type DocumentsData = { folders: DocumentFolder[]; documents: Document[] };

// Notes shared with the signed-in user from someone else's household (resolved live by the server, never a snapshot).
export type SharedNote = { shareId: string; noteId: string; title: string; body: string; checklist: NoteItem[]; sharedFromHousehold: string };
export type NoteUserShare = { id: string; userId: string; email: string; name: string };
