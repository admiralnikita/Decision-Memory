const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

type RequestOptions = {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: any;
};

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

function handleUnauthorized() {
  localStorage.removeItem("access_token");
  window.location.href = "/decision-memory/login";
}

async function request<T>(path: string, options: RequestOptions): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method,
    headers: buildHeaders(),
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  if (!response.ok) {
    if (response.status === 401) {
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
