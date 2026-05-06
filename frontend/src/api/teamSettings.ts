import { get, patch } from "../decision-memory/api/client";

type TeamSettings = {
  plan: "free" | "pro" | "premium";
  default_report_days: number;
  evaluation_scale_max: number;
  min_evaluation_coverage: string;
  allow_share_links: boolean;
  share_link_ttl_hours: number;
  data_retention_months: number;
  snapshot_frequency: "weekly" | "biweekly";
  governance_enabled: boolean;
  min_evaluated_decisions: number;
  risk_escalation_weeks: number;
  default_sla_days: number;
  executive_only_insights: boolean;
  weekly_summary_enabled: boolean;
  quality_decline_alert_enabled: boolean;
  plan_caps?: {
    max_teams: number;
    max_members: number;
    max_contexts_per_month: number;
    max_simulations_per_month: number;
    pdf_reports: boolean;
    share_links: boolean;
    governance: boolean;
    sla_automation: boolean;
  };
};

const SETTINGS_CACHE_TTL_MS = 30_000;
const settingsCache = new Map<string, { expiresAt: number; value: TeamSettings }>();
const settingsInFlight = new Map<string, Promise<TeamSettings | null>>();

export async function fetchTeamSettings(teamId: string): Promise<TeamSettings | null> {
  const now = Date.now();
  const cached = settingsCache.get(teamId);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const pending = settingsInFlight.get(teamId);
  if (pending) {
    return pending;
  }
  const promise = get<TeamSettings>(`/api/teams/${teamId}/settings/`)
    .then((result) => {
      if (result) {
        settingsCache.set(teamId, { value: result, expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS });
      }
      return result;
    })
    .catch(() => null)
    .finally(() => {
      settingsInFlight.delete(teamId);
    });
  settingsInFlight.set(teamId, promise);
  return promise;
}

export async function updateTeamSettings(
  teamId: string,
  patch: Partial<TeamSettings>
): Promise<TeamSettings | null> {
  const updated = await patch<TeamSettings>(`/api/teams/${teamId}/settings/`, patch).catch(() => null);
  if (updated) {
    settingsCache.set(teamId, { value: updated, expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS });
  }
  return updated;
}

export type { TeamSettings };
