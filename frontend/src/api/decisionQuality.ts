import { get } from "../decision-memory/api/client";

export type DecisionQuality = {
  level: "STRONG" | "MODERATE" | "NEEDS_ATTENTION" | "INSUFFICIENT_DATA";
  summary?: string;
  signals?: {
    evaluation_discipline: "GOOD" | "MEDIUM" | "LOW";
    outcome_quality: "GOOD" | "MEDIUM" | "LOW";
    risk_direction: "GOOD" | "MEDIUM" | "LOW";
    repetition_penalty: "GOOD" | "MEDIUM" | "LOW";
  };
};

export async function fetchDecisionQuality(
  teamId: string,
  dateFrom?: string,
  dateTo?: string
): Promise<DecisionQuality | null> {
  try {
    const params = new URLSearchParams();
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo) params.set("date_to", dateTo);
    const url = `/api/teams/${teamId}/decision-quality/${params.toString() ? `?${params.toString()}` : ""}`;
    return await get<DecisionQuality>(url);
  } catch {
    return null;
  }
}

export type DecisionQualitySnapshot = {
  period_start: string;
  period_end: string;
  level: "STRONG" | "MODERATE" | "NEEDS_ATTENTION" | "INSUFFICIENT_DATA";
};

export async function fetchDecisionQualityHistory(
  teamId: string,
  limit = 8,
  dateFrom?: string,
  dateTo?: string
): Promise<DecisionQualitySnapshot[]> {
  try {
    const params = new URLSearchParams({ limit: String(limit) });
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo) params.set("date_to", dateTo);
    const data = await get<{ items?: DecisionQualitySnapshot[] }>(
      `/api/teams/${teamId}/decision-quality/history/?${params.toString()}`
    );
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}
