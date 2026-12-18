// Notifications on the phone (web: Profile > Notifications). Every alert in one list with where each one goes: an email, a phone notification, or both.
// The choice is kept with the person's private plans as plans.alertChannels = { <alert switch>: { email, phone } }, which is what the server reads when it sends;
// a missing entry means both. Pure functions over the plans object.

export type AlertFlag = "overspendAlert" | "billReminders" | "expiryReminders" | "oddChargeAlerts" | "weeklyDigest";
export type AlertChannels = Partial<Record<AlertFlag, { email?: boolean; phone?: boolean }>>;
export type AlertPlans = Partial<Record<AlertFlag, boolean>> & { alertChannels?: AlertChannels };

export const NOTIFICATION_ALERTS: Array<{ flag: AlertFlag; title: string; detail: string; phone: boolean }> = [
  { flag: "overspendAlert", title: "Budget lines", detail: "When a line reaches 80% or goes over what you planned this month. Checked once a day, each line told once a month.", phone: true },
  { flag: "billReminders", title: "Bills", detail: "Two days before an unpaid monthly bill is due, and the day after if it is still unpaid.", phone: true },
  { flag: "expiryReminders", title: "Expiring documents", detail: "30 days ahead, a week ahead and on the day.", phone: true },
  { flag: "oddChargeAlerts", title: "Unusual charges", detail: "A payee charging far more than usual, or a new monthly subscription. Each charge told once.", phone: true },
  { flag: "weeklyDigest", title: "Sunday summary", detail: "Last week's spending, bills due this week and what is on the calendar.", phone: false }
];

export function notificationChannelsFor(plans: AlertPlans | undefined, flag: AlertFlag): { email: boolean; phone: boolean } {
  const saved = plans?.alertChannels?.[flag];
  return { email: !saved || saved.email !== false, phone: !saved || saved.phone !== false };
}

// Ticks or unticks one channel. Returns null when that would leave neither (the person turns the alert itself off instead).
export function setAlertChannel<P extends AlertPlans>(plans: P, flag: AlertFlag, channel: "email" | "phone", on: boolean): P | null {
  const next = { ...notificationChannelsFor(plans, flag), [channel]: on };
  if (!next.email && !next.phone) return null;
  return { ...plans, alertChannels: { ...(plans.alertChannels || {}), [flag]: next } };
}

export function toggleAlert<P extends AlertPlans>(plans: P, flag: AlertFlag): P {
  return { ...plans, [flag]: !plans[flag] };
}

export function notificationsSummary(plans: AlertPlans | undefined): string {
  const on = NOTIFICATION_ALERTS.filter((alert) => plans?.[alert.flag]);
  if (!on.length) return "Nothing is switched on yet. Tick the ones you want.";
  const where = (alert: (typeof NOTIFICATION_ALERTS)[number]) => {
    if (!alert.phone) return "email";
    const channels = notificationChannelsFor(plans, alert.flag);
    return [channels.email ? "email" : "", channels.phone ? "phone" : ""].filter(Boolean).join(" and ");
  };
  return `You will get: ${on.map((alert) => `${alert.title.toLowerCase()} (${where(alert)})`).join(", ")}.`;
}
