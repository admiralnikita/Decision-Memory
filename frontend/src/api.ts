import {
  CaptureResponse,
  DecisionResponse,
  EventItem,
  ReplicateResponse,
  SearchResponse,
  SimulateResponse
} from "./types";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    },
    ...init
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export function fetchEvents(): Promise<EventItem[]> {
  return requestJson<EventItem[]>("/events/");
}

export function searchDNA(targetId: number, query: string): Promise<SearchResponse> {
  const params = new URLSearchParams({ target_event_id: String(targetId) });
  if (query.trim()) {
    params.set("q", query.trim());
  }
  return requestJson<SearchResponse>(`/dna/search/?${params.toString()}`);
}

export function decideDNA(targetId: number, topK: number, query: string): Promise<DecisionResponse> {
  return requestJson<DecisionResponse>(`/events/${targetId}/decision/`, {
    method: "POST",
    body: JSON.stringify({ top_k: topK, query: query.trim() || undefined })
  });
}

export function simulateDNA(
  targetId: number,
  options: Array<{ label: string; dna_record_ids: number[] }>
): Promise<SimulateResponse> {
  return requestJson<SimulateResponse>(`/events/${targetId}/simulate/`, {
    method: "POST",
    body: JSON.stringify({ options })
  });
}

export async function downloadDecisionReport(
  targetId: number,
  options: Array<{ label: string; dna_record_ids: number[] }>
): Promise<Blob> {
  const response = await fetch(`${API_BASE}/events/${targetId}/report/decision.pdf`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ options })
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return response.blob();
}

export function replicateDNA(targetId: number, dnaIds: number[]): Promise<ReplicateResponse> {
  return requestJson<ReplicateResponse>(`/events/${targetId}/replicate/`, {
    method: "POST",
    body: JSON.stringify({ dna_record_ids: dnaIds })
  });
}

export function captureDNA(targetId: number, rawText: string): Promise<CaptureResponse> {
  return requestJson<CaptureResponse>(`/events/${targetId}/capture/`, {
    method: "POST",
    body: JSON.stringify({ raw_text: rawText })
  });
}

export type AuthResponse = {
  access?: string;
  refresh?: string;
  key?: string;
};

export function loginUser(username: string, password: string): Promise<AuthResponse> {
  return requestJson<AuthResponse>("/auth/login/", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
}

export function registerUser(
  username: string,
  email: string,
  password1: string,
  password2: string
): Promise<AuthResponse> {
  return requestJson<AuthResponse>("/auth/registration/", {
    method: "POST",
    body: JSON.stringify({
      username,
      email,
      password1,
      password2
    })
  });
}

export function verifyEmail(key: string): Promise<{ detail: string }> {
  return requestJson<{ detail: string }>("/auth/registration/verify-email/", {
    method: "POST",
    body: JSON.stringify({ key })
  });
}
