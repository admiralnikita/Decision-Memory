import { del, get, patch, post } from "./client";
import type {
  CaptureResponse,
  DNAUsage,
  Event,
  ReplicateResponse,
  SearchResponse,
  NotificationItem,
  SimulationResponse
} from "./types";

export type DecisionResponse = {
  candidates: unknown[];
  recommendation: {
    winner_id: number | null;
    risky: boolean;
    why: string[];
    tradeoffs: string[];
  };
};

export type DecisionHistoryItem = {
  id: number;
  title: string;
  category: string;
  avg_efficiency_score: number | null;
  reuse_count: number;
  risk_status: "RISKY" | "OK";
  warning_message: string | null;
  initiated_by_name?: string | null;
  initiated_at?: string | null;
  status?: "DRAFT" | "APPLIED" | "EVALUATED";
  latest_due_at?: string | null;
  latest_owner_name?: string | null;
  sla_status?: "OVERDUE" | "DUE_SOON" | "ON_TRACK" | "NO_DUE";
};

export type DecisionHistoryResponse = {
  results: DecisionHistoryItem[];
};

export type DecisionSlaSummary = {
  counts: {
    overdue: number;
    due_soon: number;
    on_track: number;
    no_due: number;
    total: number;
  };
  workload: Record<string, { total: number; overdue: number }>;
};

export type ReviewInboxItem = {
  usage_id: number;
  record_id: number;
  decision_title: string;
  category: string;
  context_id: number;
  context_title: string;
  status: string;
  owner_id: number | null;
  owner_name: string | null;
  due_at: string | null;
  outcome_review_date: string | null;
  avg_score: number | null;
  rated_count: number;
  priority_code: "OVERDUE" | "DUE_SOON" | "APPLIED_NO_SCORE" | "RISKY_REUSE" | "UNASSIGNED" | "DRAFT";
  urgency: "HIGH" | "MEDIUM" | "LOW";
  recommended_action: string;
  reasons: string[];
  warning_message: string | null;
  expected_outcome_metric: string;
  expected_outcome_target: string;
};

export type ReviewInboxResponse = {
  summary: {
    total: number;
    high: number;
    medium: number;
    low: number;
    overdue: number;
    unassigned: number;
    risky: number;
  };
  items: ReviewInboxItem[];
};

export type DecisionHistoryDetail = {
  record: {
    id: number;
    title: string;
    category: string;
    impact_metric: string;
    confidence: string;
    avg_efficiency_score: number | null;
    reuse_count: number;
    risk_status: "RISKY" | "OK";
    warning_message: string | null;
  };
  usages: {
    id: number;
    status: string;
    efficiency_score: number | null;
    initiated_at: string;
    target_event_title: string;
  }[];
};

export type DecisionQualityScore = {
  level: "STRONG" | "MODERATE" | "NEEDS_ATTENTION";
  summary: string;
  signals: {
    evaluation_discipline: "GOOD" | "MEDIUM" | "LOW";
    outcome_quality: "GOOD" | "MEDIUM" | "LOW";
    risk_direction: "GOOD" | "MEDIUM" | "LOW";
    repetition_penalty: "GOOD" | "MEDIUM" | "LOW";
  };
};

export type LoginResponse = {
  access?: string;
  refresh?: string;
  key?: string;
};

export type ShareLinkResponse = {
  url: string;
  expires_at: string;
};

export type DecisionPlaybookStep = {
  step: number;
  title: string;
  action: string;
  category: string;
  dna_record_id: number;
  based_on: {
    impact_metric: string;
    avg_score: number | null;
    rated_count: number;
  };
  risk_status: "RISKY" | "OK";
  warning_message: string | null;
};

export type DecisionPlaybookPreviewResponse = {
  playbook_type: "LAUNCH_READINESS";
  title: string;
  summary: string;
  steps: DecisionPlaybookStep[];
  risk_watchlist: Array<{
    pattern: string;
    category: string;
    trend: string;
  }>;
};

export type DecisionPlaybookApplyResponse = {
  playbook_type: "LAUNCH_READINESS";
  summary: {
    created: number;
    reused_draft: number;
    blocked_existing: number;
    total: number;
  };
  usages: DNAUsage[];
};

// Contexts
export function listContexts(): Promise<Event[]> {
  return get<Event[]>("/api/events/");
}

export function getContext(id: number): Promise<Event> {
  return get<Event>(`/api/events/${id}/`);
}

export function createContext(data: Partial<Event>): Promise<Event> {
  return post<Event>("/api/events/", data);
}

export function updateContext(id: number, data: Partial<Event>): Promise<Event> {
  return patch<Event>(`/api/events/${id}/`, data);
}

export function deleteContext(id: number): Promise<void> {
  return del<void>(`/api/events/${id}/`);
}

// Capture
export function captureDecisions(contextId: number, rawText: string): Promise<CaptureResponse> {
  return post<CaptureResponse>(`/api/events/${contextId}/capture/`, { raw_text: rawText });
}

// Search
export function searchDecisions(contextId: number, query?: string): Promise<SearchResponse> {
  const params = new URLSearchParams({ target_event_id: String(contextId) });
  if (query) {
    params.set("q", query);
  }
  return get<SearchResponse>(`/api/dna/search/?${params.toString()}`);
}

// Decision selection
export function selectDecision(contextId: number, dnaRecordId: number): Promise<DecisionResponse> {
  return post<DecisionResponse>(`/api/events/${contextId}/decision/`, {
    dna_record_id: dnaRecordId
  });
}

// Replicate
export function replicateDecisions(
  contextId: number,
  dnaRecordIds: number[]
): Promise<ReplicateResponse> {
  return post<ReplicateResponse>(`/api/events/${contextId}/replicate/`, {
    dna_record_ids: dnaRecordIds
  });
}

export function listContextUsages(contextId: number): Promise<ReplicateResponse> {
  return get<ReplicateResponse>(`/api/events/${contextId}/usages/`);
}

// Simulation
export function simulateDecisions(contextId: number): Promise<SimulationResponse> {
  return post<SimulationResponse>(`/api/events/${contextId}/simulate/`);
}

// Playbook
export function previewDecisionPlaybook(
  contextId: number,
  limit = 6
): Promise<DecisionPlaybookPreviewResponse> {
  return get<DecisionPlaybookPreviewResponse>(
    `/api/events/${contextId}/playbook/preview/?limit=${encodeURIComponent(String(limit))}`
  );
}

export function applyDecisionPlaybook(
  contextId: number,
  dnaRecordIds?: number[]
): Promise<DecisionPlaybookApplyResponse> {
  const body = dnaRecordIds && dnaRecordIds.length ? { dna_record_ids: dnaRecordIds } : {};
  return post<DecisionPlaybookApplyResponse>(`/api/events/${contextId}/playbook/apply/`, body);
}

// History
export function getDecisionHistory(): Promise<DecisionHistoryResponse> {
  return get<DecisionHistoryResponse>("/api/dna/history/");
}

export function getDecisionHistoryDetail(id: number): Promise<DecisionHistoryDetail> {
  return get<DecisionHistoryDetail>(`/api/dna/history/${id}/`);
}

export function getDecisionPatterns(): Promise<any[]> {
  return get<any[]>("/api/decision-patterns/");
}

export function fetchDecisionSlaSummary(teamId: string | number): Promise<DecisionSlaSummary> {
  return get<DecisionSlaSummary>(`/api/teams/${teamId}/decision-sla/summary/`);
}

export function fetchReviewInbox(teamId: string | number): Promise<ReviewInboxResponse> {
  return get<ReviewInboxResponse>(`/api/teams/${teamId}/review-inbox/`);
}

function gradeEvaluationDiscipline(evaluatedCount: number, totalCount: number) {
  if (totalCount <= 0) return "LOW";
  const pct = (evaluatedCount / totalCount) * 100;
  if (pct > 70) return "GOOD";
  if (pct >= 40) return "MEDIUM";
  return "LOW";
}

function gradeOutcomeQuality(avgScore: number | null) {
  if (avgScore === null || Number.isNaN(avgScore)) return "LOW";
  if (avgScore >= 7) return "GOOD";
  if (avgScore >= 5) return "MEDIUM";
  return "LOW";
}

function gradeRiskDirection(patterns: any[]) {
  const worsening = patterns.filter((p) => p.trend === "WORSENING").length;
  const improving = patterns.filter((p) => p.trend === "IMPROVING").length;
  if (improving > worsening) return "GOOD";
  if (improving === worsening) return "MEDIUM";
  return "LOW";
}

function gradeRepetitionPenalty(patterns: any[]) {
  const occurrences = patterns.reduce(
    (sum, pattern) => sum + (pattern.occurrences ?? 0),
    0
  );
  if (occurrences === 0) return "GOOD";
  if (occurrences <= 3) return "MEDIUM";
  return "LOW";
}

function summarizeQuality(level: DecisionQualityScore["level"], signals: DecisionQualityScore["signals"]) {
  const good = Object.values(signals).filter((value) => value === "GOOD").length;
  const low = Object.values(signals).filter((value) => value === "LOW").length;
  if (level === "STRONG") {
    return "Consistent evaluation and outcomes are reflected in most signals.";
  }
  if (level === "NEEDS_ATTENTION") {
    return "Multiple signals indicate gaps in evaluation or repeated low-performing decisions.";
  }
  if (low >= 2) {
    return "Signals are mixed; focus on areas with low ratings to improve learning.";
  }
  if (good >= 2) {
    return "Signals are mixed with several positive indicators.";
  }
  return "Signals are mixed across evaluation, outcomes, and risk direction.";
}

function levelFromSignals(signals: DecisionQualityScore["signals"]) {
  const good = Object.values(signals).filter((value) => value === "GOOD").length;
  const low = Object.values(signals).filter((value) => value === "LOW").length;
  if (good >= 3) return "STRONG";
  if (low >= 3) return "NEEDS_ATTENTION";
  return "MODERATE";
}

export async function fetchDecisionQualityScore(): Promise<DecisionQualityScore> {
  const [history, patterns] = await Promise.all([
    getDecisionHistory(),
    getDecisionPatterns()
  ]);
  const items = history?.results ?? [];
  const evaluated = items.filter((item) => item.status === "EVALUATED");
  const totalCount = items.length;
  const evaluatedCount = evaluated.length;
  const avgScore =
    evaluated.length > 0
      ? evaluated.reduce((sum, item) => sum + (item.avg_efficiency_score ?? 0), 0) /
        evaluated.length
      : null;

  const evaluation_discipline = gradeEvaluationDiscipline(evaluatedCount, totalCount);
  const outcome_quality = gradeOutcomeQuality(avgScore);
  const risk_direction = gradeRiskDirection(patterns || []);
  const repetition_penalty = gradeRepetitionPenalty(patterns || []);

  const signals = {
    evaluation_discipline,
    outcome_quality,
    risk_direction,
    repetition_penalty
  } as DecisionQualityScore["signals"];

  const level = levelFromSignals(signals);
  return {
    level,
    summary: summarizeQuality(level, signals),
    signals
  };
}

// Team invites + notifications
export function inviteTeamMember(teamId: string | number, email: string) {
  return post<{ id: number; email: string; status: string }>(
    `/api/teams/${teamId}/invites/`,
    { email }
  );
}

export async function listNotifications(params?: {
  status?: "active" | "resolved" | "all";
  unread?: boolean;
}): Promise<{ results: NotificationItem[] }> {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.unread) query.set("unread", "1");
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return get<{ results: NotificationItem[] }>(`/api/notifications/${suffix}`);
}

export async function respondNotification(notificationId: number, action: "accept" | "decline" | "read") {
  return post<{ status: string }>(`/api/notifications/${notificationId}/${action}/`);
}

export async function markAllNotificationsRead() {
  return post<{ status: string }>("/api/notifications/mark-all-read/");
}

export async function listTeamMembers(teamId: string | number): Promise<{ results: { user_id: number; email: string; status: string; last_seen: string | null }[] }> {
  return get<{ results: { user_id: number; email: string; status: string; last_seen: string | null }[] }>(`/api/teams/${teamId}/members/`);
}

export async function fetchDecisionDebt(teamId: string | number): Promise<{
  total_decisions: number;
  evaluated_decisions: number;
  applied_decisions: number;
  debt_count: number;
  debt_ratio: number;
  summary: string;
}> {
  return get(`/api/teams/${teamId}/decision-debt/`);
}

export async function fetchDecisionDebtTrend(teamId: string | number, weeks = 8): Promise<{ items: any[] }> {
  return get(`/api/teams/${teamId}/decision-debt/trend/?weeks=${weeks}`);
}

export function createShareLink(teamId: string | number, payload?: { ttl_hours?: number }) {
  return post<ShareLinkResponse>(`/api/teams/${teamId}/share-links/`, payload ?? {});
}

export function listTeams(): Promise<Array<{ id: number; name: string }>> {
  return get<Array<{ id: number; name: string }>>("/api/teams/");
}

export function createTeam(data: { name: string }): Promise<{ id: number; name: string }> {
  return post<{ id: number; name: string }>("/api/teams/", data);
}

export type BillingCheckoutResponse = {
  purchase_id: number;
  plan: "pro" | "premium";
  amount_usd: number;
  currency: string;
  checkout_token: string;
  checkout_url: string;
  status: string;
  provider?: "internal" | "apipay";
  provider_payload?: {
    invoice_id?: string;
    invoice_status?: string;
    raw?: Record<string, any>;
  };
};

export type BillingConfirmResponse = {
  purchase_id: number;
  status: string;
  plan: "free" | "pro" | "premium";
  confirmed_at?: string | null;
};

export function createSubscriptionCheckout(
  teamId: string | number,
  payload: { plan: "pro" | "premium"; phone_number?: string; amount_kzt?: number }
): Promise<BillingCheckoutResponse> {
  return post<BillingCheckoutResponse>(`/api/teams/${teamId}/billing/checkout/`, payload);
}

export function confirmSubscriptionCheckout(
  teamId: string | number,
  payload: { checkout_token: string; payment_id?: string }
): Promise<BillingConfirmResponse> {
  return post<BillingConfirmResponse>(`/api/teams/${teamId}/billing/confirm/`, payload);
}

// Evaluation
export function updateDecisionScore(usageId: number, score: number): Promise<DNAUsage> {
  return patch<DNAUsage>(`/api/dna_usages/${usageId}/`, {
    efficiency_score: score
  });
}

export function updateDecisionSla(
  usageId: number,
  payload: { owner?: number | null; due_at?: string | null }
): Promise<DNAUsage> {
  return patch<DNAUsage>(`/api/dna_usages/${usageId}/`, payload);
}

export function updateDecisionUsage(
  usageId: number,
  payload: Partial<DNAUsage>
): Promise<DNAUsage> {
  return patch<DNAUsage>(`/api/dna_usages/${usageId}/`, payload);
}

// Auth
export function login(credentials: { username: string; password: string }): Promise<LoginResponse> {
  return post<LoginResponse>("/api/auth/login/", credentials);
}

export function register(data: {
  username: string;
  email: string;
  password1: string;
  password2: string;
}): Promise<LoginResponse> {
  return post<LoginResponse>("/api/auth/registration/", data);
}

export function socialLogin(data: {
  provider: "github" | "google" | "apple";
  code: string;
  redirect_uri: string;
}): Promise<LoginResponse> {
  return post<LoginResponse>("/api/auth/social/login/", data);
}
