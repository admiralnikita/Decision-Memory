import { navigate } from "../router";
import { clearSessionStorage, getAccessToken, getActiveTeamId, getRefreshToken, storeAuthTokens } from "../auth/session";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

type RequestOptions = {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: any;
};

function buildHeaders() {
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const teamId = getActiveTeamId();
  if (teamId) {
    headers["X-Team-ID"] = teamId;
  }
  return headers;
}

function handleUnauthorized() {
  clearSessionStorage();
  navigate("/decision-memory/login", { replace: true });
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    return false;
  }
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = fetch(`${BASE_URL}/api/auth/token/refresh/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ refresh: refreshToken })
  })
    .then(async (response) => {
      if (!response.ok) {
        return false;
      }
      const payload = (await response.json()) as { access?: string; refresh?: string };
      if (!payload.access) {
        return false;
      }
      storeAuthTokens(payload);
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

async function request<T>(path: string, options: RequestOptions, allowRefresh = true): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method,
    headers: buildHeaders(),
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  if (!response.ok) {
    if (response.status === 401) {
      if (allowRefresh && (await refreshAccessToken())) {
        return request<T>(path, options, false);
      }
      handleUnauthorized();
    }
    const message = await response.text();
    throw new Error(`HTTP ${response.status}: ${message || response.statusText}`);
  }

  if (response.status === 204 || options.method === "DELETE") {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function get<T>(url: string): Promise<T> {
  return request<T>(url, { method: "GET" });
}

export function post<T>(url: string, body?: any): Promise<T> {
  return request<T>(url, { method: "POST", body });
}

export function patch<T>(url: string, body?: any): Promise<T> {
  return request<T>(url, { method: "PATCH", body });
}

export function put<T>(url: string, body?: any): Promise<T> {
  return request<T>(url, { method: "PUT", body });
}

export function del<T>(url: string): Promise<void> {
  return request<T>(url, { method: "DELETE" });
}
