/**
 * Canonical taxonomy for status / category / type labels rendered in the dashboard.
 *
 * UI translation layer only — does NOT touch API/DB shapes. When the API returns a
 * value, normalise via the `*FromApi` mapper, then use `getLabel` / `getTone` to
 * render. Colours map exclusively onto Eaze pill tone tokens
 * (`pill-success | pill-info | pill-warn | pill-danger | pill-muted`).
 */

export type PillTone = 'pill-success' | 'pill-info' | 'pill-warn' | 'pill-danger' | 'pill-muted';

// --- Customer status ----------------------------------------------------------
export type CustomerStatus = 'active' | 'inactive' | 'suspended' | 'pending';

const CUSTOMER_LABEL: Record<CustomerStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
  suspended: 'Suspended',
  pending: 'Pending',
};

const CUSTOMER_TONE: Record<CustomerStatus, PillTone> = {
  active: 'pill-success',
  inactive: 'pill-muted',
  suspended: 'pill-danger',
  pending: 'pill-warn',
};

export function customerStatusFromApi(value: string | null | undefined): CustomerStatus {
  const v = (value ?? '').toLowerCase();
  if (v === 'active' || v === 'live' || v === 'enabled') return 'active';
  if (v === 'suspended' || v === 'churned' || v === 'banned') return 'suspended';
  if (v === 'pending' || v === 'invited') return 'pending';
  return 'inactive';
}

// --- Application status -------------------------------------------------------
export type ApplicationStatus =
  | 'pending'
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'declined'
  | 'funded';

const APPLICATION_LABEL: Record<ApplicationStatus, string> = {
  pending: 'Pending',
  submitted: 'Submitted',
  in_review: 'In review',
  approved: 'Approved',
  declined: 'Declined',
  funded: 'Funded',
};

const APPLICATION_TONE: Record<ApplicationStatus, PillTone> = {
  pending: 'pill-muted',
  submitted: 'pill-info',
  in_review: 'pill-warn',
  approved: 'pill-success',
  declined: 'pill-danger',
  funded: 'pill-success',
};

export function applicationStatusFromApi(value: string | null | undefined): ApplicationStatus {
  const v = (value ?? '').toLowerCase();
  if (v === 'submitted') return 'submitted';
  if (v === 'in_review' || v === 'review') return 'in_review';
  if (v === 'approved') return 'approved';
  if (v === 'declined' || v === 'rejected') return 'declined';
  if (v === 'funded') return 'funded';
  return 'pending';
}

// --- Export status ------------------------------------------------------------
export type ExportStatus = 'queued' | 'processing' | 'ready' | 'failed' | 'expired';

const EXPORT_LABEL: Record<ExportStatus, string> = {
  queued: 'Queued',
  processing: 'Processing',
  ready: 'Ready',
  failed: 'Failed',
  expired: 'Expired',
};

const EXPORT_TONE: Record<ExportStatus, PillTone> = {
  queued: 'pill-muted',
  processing: 'pill-warn',
  ready: 'pill-success',
  failed: 'pill-danger',
  expired: 'pill-muted',
};

export function exportStatusFromApi(value: string | null | undefined): ExportStatus {
  const v = (value ?? '').toLowerCase();
  if (v === 'pending' || v === 'queued') return 'queued';
  if (v === 'running' || v === 'processing') return 'processing';
  if (v === 'completed' || v === 'ready' || v === 'done') return 'ready';
  if (v === 'failed' || v === 'error') return 'failed';
  if (v === 'expired') return 'expired';
  return 'queued';
}

// --- Webhook status -----------------------------------------------------------
export type WebhookStatus = 'delivered' | 'retrying' | 'failed';

const WEBHOOK_LABEL: Record<WebhookStatus, string> = {
  delivered: 'Delivered',
  retrying: 'Retrying',
  failed: 'Failed',
};

const WEBHOOK_TONE: Record<WebhookStatus, PillTone> = {
  delivered: 'pill-success',
  retrying: 'pill-warn',
  failed: 'pill-danger',
};

export function webhookStatusFromApi(value: string | null | undefined): WebhookStatus {
  const v = (value ?? '').toLowerCase();
  if (v === 'processed' || v === 'delivered' || v === 'ok') return 'delivered';
  if (v === 'received' || v === 'replayed' || v === 'retrying' || v === 'pending')
    return 'retrying';
  return 'failed';
}

// --- Lender decision ----------------------------------------------------------
export type LenderDecision = 'approved' | 'declined' | 'pending' | 'referred';

const LENDER_LABEL: Record<LenderDecision, string> = {
  approved: 'Approved',
  declined: 'Declined',
  pending: 'Pending',
  referred: 'Referred',
};

const LENDER_TONE: Record<LenderDecision, PillTone> = {
  approved: 'pill-success',
  declined: 'pill-danger',
  pending: 'pill-muted',
  referred: 'pill-warn',
};

export function lenderDecisionFromApi(value: string | null | undefined): LenderDecision {
  const v = (value ?? '').toLowerCase();
  if (v === 'approved') return 'approved';
  if (v === 'declined' || v === 'rejected') return 'declined';
  if (v === 'referred') return 'referred';
  return 'pending';
}

// --- Lender tier (risk band) --------------------------------------------------
export type LenderTier = 'prime' | 'near_prime' | 'subprime' | 'deep_subprime' | 'card_linked';

const LENDER_TIER_LABEL: Record<LenderTier, string> = {
  prime: 'Prime',
  near_prime: 'Near-prime',
  subprime: 'Subprime',
  deep_subprime: 'Deep subprime',
  card_linked: 'Card-linked',
};

const LENDER_TIER_TONE: Record<LenderTier, PillTone> = {
  prime: 'pill-success',
  near_prime: 'pill-info',
  subprime: 'pill-warn',
  deep_subprime: 'pill-danger',
  card_linked: 'pill-muted',
};

export function lenderTierFromApi(value: string | null | undefined): LenderTier {
  const v = (value ?? '').toLowerCase();
  if (v === 'prime') return 'prime';
  if (v === 'near_prime') return 'near_prime';
  if (v === 'subprime') return 'subprime';
  if (v === 'deep_subprime') return 'deep_subprime';
  return 'card_linked';
}

// --- Funding status -----------------------------------------------------------
export type FundingStatus = 'funded' | 'pending' | 'failed' | 'reversed';

const FUNDING_LABEL: Record<FundingStatus, string> = {
  funded: 'Funded',
  pending: 'Pending',
  failed: 'Failed',
  reversed: 'Reversed',
};

const FUNDING_TONE: Record<FundingStatus, PillTone> = {
  funded: 'pill-success',
  pending: 'pill-muted',
  failed: 'pill-danger',
  reversed: 'pill-danger',
};

export function fundingStatusFromApi(value: string | null | undefined): FundingStatus {
  const v = (value ?? '').toLowerCase();
  if (v === 'funded' || v === 'completed' || v === 'success') return 'funded';
  if (v === 'failed' || v === 'error') return 'failed';
  if (v === 'reversed' || v === 'clawback') return 'reversed';
  return 'pending';
}

// --- Revenue stream -----------------------------------------------------------
export type RevenueStream = 'pixie' | 'micamp';

const REVENUE_STREAM_LABEL: Record<RevenueStream, string> = {
  pixie: 'Pixie',
  micamp: 'MiCamp',
};

const REVENUE_STREAM_TONE: Record<RevenueStream, PillTone> = {
  pixie: 'pill-success',
  micamp: 'pill-warn',
};

export function revenueStreamFromApi(value: string | null | undefined): RevenueStream {
  return (value ?? '').toLowerCase() === 'micamp' ? 'micamp' : 'pixie';
}

// --- Revenue event type -------------------------------------------------------
export type RevenueEventType =
  | 'accrual'
  | 'pixie_margin'
  | 'processing_fee'
  | 'clawback'
  | 'reversal'
  | 'adjustment';

const REVENUE_EVENT_LABEL: Record<RevenueEventType, string> = {
  accrual: 'Accrual',
  pixie_margin: 'Pixie margin',
  processing_fee: 'Processing fee',
  clawback: 'Clawback',
  reversal: 'Reversal',
  adjustment: 'Adjustment',
};

const REVENUE_EVENT_TONE: Record<RevenueEventType, PillTone> = {
  accrual: 'pill-info',
  pixie_margin: 'pill-success',
  processing_fee: 'pill-info',
  clawback: 'pill-danger',
  reversal: 'pill-danger',
  adjustment: 'pill-muted',
};

export function revenueEventTypeFromApi(value: string | null | undefined): RevenueEventType {
  const v = (value ?? '').toLowerCase();
  if (v === 'pixie_margin') return 'pixie_margin';
  if (v === 'processing_fee') return 'processing_fee';
  if (v === 'clawback') return 'clawback';
  if (v === 'reversal') return 'reversal';
  if (v === 'adjustment') return 'adjustment';
  return 'accrual';
}

// --- Activity kind (overview / dashboard ticker) ------------------------------
export type ActivityKind = 'application' | 'decision' | 'funding' | 'revenue' | 'partner';

const ACTIVITY_LABEL: Record<ActivityKind, string> = {
  application: 'Application',
  decision: 'Decision',
  funding: 'Funding',
  revenue: 'Revenue',
  partner: 'Partner',
};

const ACTIVITY_TONE: Record<ActivityKind, PillTone> = {
  application: 'pill-info',
  decision: 'pill-warn',
  funding: 'pill-success',
  revenue: 'pill-success',
  partner: 'pill-muted',
};

// --- Generic getters ----------------------------------------------------------
export const customerStatus = {
  getLabel: (s: CustomerStatus): string => CUSTOMER_LABEL[s],
  getTone: (s: CustomerStatus): PillTone => CUSTOMER_TONE[s],
  values: [
    'active',
    'inactive',
    'suspended',
    'pending',
  ] as const satisfies readonly CustomerStatus[],
};

export const applicationStatus = {
  getLabel: (s: ApplicationStatus): string => APPLICATION_LABEL[s],
  getTone: (s: ApplicationStatus): PillTone => APPLICATION_TONE[s],
  values: [
    'pending',
    'submitted',
    'in_review',
    'approved',
    'declined',
    'funded',
  ] as const satisfies readonly ApplicationStatus[],
};

export const exportStatus = {
  getLabel: (s: ExportStatus): string => EXPORT_LABEL[s],
  getTone: (s: ExportStatus): PillTone => EXPORT_TONE[s],
  values: [
    'queued',
    'processing',
    'ready',
    'failed',
    'expired',
  ] as const satisfies readonly ExportStatus[],
};

export const webhookStatus = {
  getLabel: (s: WebhookStatus): string => WEBHOOK_LABEL[s],
  getTone: (s: WebhookStatus): PillTone => WEBHOOK_TONE[s],
  values: ['delivered', 'retrying', 'failed'] as const satisfies readonly WebhookStatus[],
};

export const lenderDecision = {
  getLabel: (s: LenderDecision): string => LENDER_LABEL[s],
  getTone: (s: LenderDecision): PillTone => LENDER_TONE[s],
  values: [
    'approved',
    'declined',
    'pending',
    'referred',
  ] as const satisfies readonly LenderDecision[],
};

export const lenderTier = {
  getLabel: (s: LenderTier): string => LENDER_TIER_LABEL[s],
  getTone: (s: LenderTier): PillTone => LENDER_TIER_TONE[s],
  values: [
    'prime',
    'near_prime',
    'subprime',
    'deep_subprime',
    'card_linked',
  ] as const satisfies readonly LenderTier[],
};

export const fundingStatus = {
  getLabel: (s: FundingStatus): string => FUNDING_LABEL[s],
  getTone: (s: FundingStatus): PillTone => FUNDING_TONE[s],
  values: ['funded', 'pending', 'failed', 'reversed'] as const satisfies readonly FundingStatus[],
};

export const revenueStream = {
  getLabel: (s: RevenueStream): string => REVENUE_STREAM_LABEL[s],
  getTone: (s: RevenueStream): PillTone => REVENUE_STREAM_TONE[s],
  values: ['pixie', 'micamp'] as const satisfies readonly RevenueStream[],
};

export const revenueEventType = {
  getLabel: (s: RevenueEventType): string => REVENUE_EVENT_LABEL[s],
  getTone: (s: RevenueEventType): PillTone => REVENUE_EVENT_TONE[s],
  values: [
    'accrual',
    'pixie_margin',
    'processing_fee',
    'clawback',
    'reversal',
    'adjustment',
  ] as const satisfies readonly RevenueEventType[],
};

export const activityKind = {
  getLabel: (s: ActivityKind): string => ACTIVITY_LABEL[s],
  getTone: (s: ActivityKind): PillTone => ACTIVITY_TONE[s],
  values: [
    'application',
    'decision',
    'funding',
    'revenue',
    'partner',
  ] as const satisfies readonly ActivityKind[],
};
