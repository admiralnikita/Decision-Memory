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

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

function buildHeaders() {
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  const token = localStorage.getItem("access_token");
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const teamId = localStorage.getItem("active_team_id");
  if (teamId) {
    headers["X-Team-ID"] = teamId;
  }
  return headers;
}

export async function fetchDecisionQuality(
  teamId: string,
  dateFrom?: string,
  dateTo?: string
): Promise<DecisionQuality | null> {
  try {
    const params = new URLSearchParams();
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo) params.set("date_to", dateTo);
    const url = `${API_BASE}/api/teams/${teamId}/decision-quality/${params.toString() ? `?${params.toString()}` : ""}`;
    const response = await fetch(url, {
      method: "GET",
      headers: buildHeaders()
    });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as DecisionQuality;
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
    const response = await fetch(
      `${API_BASE}/api/teams/${teamId}/decision-quality/history/?${params.toString()}`,
      {
        method: "GET",
        headers: buildHeaders()
      }
    );
    if (!response.ok) {
      return [];
    }
    const data = await response.json();
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}
