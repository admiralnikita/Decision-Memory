import React, { useMemo, useState } from "react";
import {
  captureDNA,
  decideDNA,
  downloadDecisionReport,
  fetchEvents,
  loginUser,
  registerUser,
  replicateDNA,
  searchDNA,
  simulateDNA,
  verifyEmail
} from "./api";
import {
  CaptureResponse,
  DecisionResponse,
  DNARecord,
  EventItem,
  ReplicateResponse,
  SearchResponse,
  SimulateResponse
} from "./types";

const AUTH_TABS = ["Search", "Decision", "Simulate", "Capture", "Replicate"] as const;
const GUEST_TABS = ["Search", "Decision"] as const;

type Tab = (typeof AUTH_TABS)[number];

type OptionDraft = {
  label: string;
  idsText: string;
};

const mockEvent: EventItem = {
  id: 1,
  title: "Retail Banking Digital Week",
  description: "Planned offline strategy week for retail banking leaders.",
  event_format: "OFFLINE",
  attendees_count: 180,
  date: "2025-02-10",
  is_completed: false
};

const mockSearch: SearchResponse = {
  results: [
    {
      id: 689,
      source_event: 76,
      category: "LOGISTICS",
      title: "Staggered registration slots",
      core_instruction: "Split registration into three timed slots and route attendees to separate entrances.",
      impact_metric: "Reduced entry queues by 35%",
      confidence: "HIGH",
      evidence_snippet: "Slot-based registration cut the entry bottleneck.",
      source_context: "Branch Operations Summit (170, OFFLINE)",
      avg_score: 7.5,
      rated_count: 2,
      explanation: {
        recommended: true,
        status: "RECOMMENDED",
        score: 0.95,
        reasons: [
          { code: "FORMAT_MATCH", message: "Event format matches the target event." },
          { code: "SCALE_SIMILAR", message: "Event scale is similar to the target." },
          { code: "PROVEN_EFFECTIVE", message: "Historically effective in prior usage." }
        ],
        risk_flags: []
      }
    },
    {
      id: 685,
      source_event: 73,
      category: "RISKS",
      title: "Unified KYC checklist",
      core_instruction: "Prepare one KYC checklist and rehearse two control cases before sessions.",
      impact_metric: "Reduced KYC errors by 18%",
      confidence: "HIGH",
      evidence_snippet: "Unified KYC checklist reduced review errors.",
      source_context: "Risk & Compliance Forum 2024 (200, OFFLINE)",
      avg_score: 7.0,
      rated_count: 2,
      explanation: {
        recommended: true,
        status: "RECOMMENDED",
        score: 0.9,
        reasons: [
          { code: "FORMAT_MATCH", message: "Event format matches the target event." },
          { code: "SCALE_SIMILAR", message: "Event scale is similar to the target." },
          { code: "PROVEN_EFFECTIVE", message: "Historically effective in prior usage." }
        ],
        risk_flags: []
      }
    },
    {
      id: 691,
      source_event: 73,
      category: "RISKS",
      title: "Skip sanctions review",
      core_instruction: "Omit additional sanctions checks before the demo.",
      impact_metric: "Saved 10 minutes of prep",
      confidence: "LOW",
      evidence_snippet: "Skipping checks caused review gaps.",
      source_context: "Risk & Compliance Forum 2024 (200, OFFLINE)",
      avg_score: 2.5,
      rated_count: 2,
      explanation: {
        recommended: false,
        status: "RISKY",
        score: 0.32,
        reasons: [
          { code: "FORMAT_MATCH", message: "Event format matches the target event." },
          { code: "SCALE_SIMILAR", message: "Event scale is similar to the target." }
        ],
        risk_flags: [
          { code: "REPEATED_FAILURE", message: "Repeated low effectiveness ratings." },
          { code: "LOW_CONFIDENCE", message: "Low confidence in this insight." }
        ]
      }
    }
  ]
};

const mockDecision: DecisionResponse = {
  candidates: mockSearch.results,
  recommendation: {
    winner_id: mockSearch.results[0].id,
    risky: false,
    why: [
      "Event format matches the target event.",
      "Event scale is similar to the target.",
      "Historically effective in prior usage."
    ],
    tradeoffs: []
  }
};

const mockSimulate: SimulateResponse = {
  options: [],
  ranked_groups: [
    {
      label: "Option A",
      dna_record_ids: [689, 685],
      items: mockSearch.results.slice(0, 2),
      score: 0.9,
      base_score: 0.92,
      group_status: "RECOMMENDED",
      group_score: 0.9,
      risky_count: 0,
      hard_risky_count: 0,
      soft_risky_count: 0,
      coverage: ["LOGISTICS", "RISKS"],
      distinct_categories_count: 2,
      group_trace: [
        "Base score: 0.92",
        "Hard risks: 0, Soft risks: 0",
        "Coverage: LOGISTICS, RISKS",
        "Coverage bonus: 0.05",
        "Penalties: hard=0.00, soft=0.00",
        "Final group_score: 0.90 | status=RECOMMENDED"
      ]
    },
    {
      label: "Option B",
      dna_record_ids: [691],
      items: [mockSearch.results[2]],
      score: 0.32,
      base_score: 0.32,
      group_status: "RISKY",
      group_score: 0.32,
      risky_count: 1,
      hard_risky_count: 1,
      soft_risky_count: 1,
      coverage: ["RISKS"],
      distinct_categories_count: 1,
      group_trace: [
        "Base score: 0.32",
        "Hard risks: 1, Soft risks: 1",
        "Coverage: RISKS",
        "Coverage bonus: 0.00",
        "Penalties: hard=0.25, soft=0.10",
        "Final group_score: 0.32 | status=RISKY"
      ]
    }
  ],
  winner: { label: "Option A", score: 0.9, risky: false },
  decision_trace: [
    "Received 2 groups for simulation",
    "Loaded 3 unique DNA records across all groups",
    "Computed per-DNA reasoning explanations (status/score/risk flags)",
    "Computed group scores (base score + hard/soft penalties + coverage bonus)",
    "Sorted groups by status priority, group_score, hard/soft risks, label",
    "Selected winner: Option A (status=RECOMMENDED, score=0.90)"
  ]
};

const mockCapture: CaptureResponse = {
  processed_records: 2,
  skipped_count: 0,
  records: mockSearch.results.slice(0, 2)
};

function parseIds(raw: string): number[] {
  return raw
    .split(/[,\s]+/)
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isFinite(value) && value > 0);
}

function statusClass(status?: string) {
  if (status === "RECOMMENDED") return "badge recommended";
  if (status === "RISKY") return "badge risky";
  return "badge neutral";
}

const OAUTH_CONFIG = {
  github: {
    label: "Continue with GitHub",
    authUrl: "https://github.com/login/oauth/authorize",
    clientId: import.meta.env.VITE_GITHUB_CLIENT_ID,
    scopes: ["read:user", "user:email"]
  },
  google: {
    label: "Continue with Google",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID,
    scopes: ["openid", "email", "profile"]
  },
  apple: {
    label: "Continue with Apple",
    authUrl: "https://appleid.apple.com/auth/authorize",
    clientId: import.meta.env.VITE_APPLE_CLIENT_ID,
    scopes: ["name", "email"]
  }
} as const;

type OAuthProvider = keyof typeof OAUTH_CONFIG;

function startOAuth(provider: OAuthProvider) {
  const config = OAUTH_CONFIG[provider];
  if (!config.clientId) {
    throw new Error(`${provider} client id is not configured.`);
  }
  const redirectUri = `${window.location.origin}/auth/callback`;
  const state = crypto.randomUUID();
  sessionStorage.setItem("oauth_state", state);
  sessionStorage.setItem("oauth_provider", provider);

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: config.scopes.join(" "),
    state
  });

  if (provider === "apple") {
    params.set("response_mode", "query");
  }

  window.location.href = `${config.authUrl}?${params.toString()}`;
}

function Chip({ label }: { label: string }) {
  return <span className="chip">{label}</span>;
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="card">{children}</div>;
}

function SectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="section-header">
      <div>
        <h3>{title}</h3>
        {subtitle ? <p className="meta">{subtitle}</p> : null}
      </div>
    </div>
  );
}

function Collapsible({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="collapsible">
      <summary>{title}</summary>
      <div className="collapsible-body">{children}</div>
    </details>
  );
}

function AuthCallback({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = React.useState("Signing you in...");
  const startedRef = React.useRef(false);

  React.useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const expectedState = sessionStorage.getItem("oauth_state");
    const provider = sessionStorage.getItem("oauth_provider");

    if (!code || !state || state !== expectedState || !provider) {
      setStatus("Invalid auth response. Please try again.");
      return;
    }

    const redirect_uri = `${window.location.origin}/auth/callback`;

    fetch(`/api/auth/social/login/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, code, redirect_uri })
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      })
      .then((data) => {
        setStatus("Signed in. Redirecting...");
        localStorage.setItem("access_token", data.access);
        localStorage.setItem("refresh_token", data.refresh);
        window.history.replaceState({}, "", "/");
        sessionStorage.removeItem("auth_notice");
        onDone();
      })
      .catch(() => {
        setStatus("Login failed. Please try again.");
      });
  }, [onDone]);

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <h2>Authenticating</h2>
        <p className="meta">{status}</p>
      </div>
    </div>
  );
}

function VerifyEmail() {
  const [status, setStatus] = React.useState("Verifying email...");
  const [done, setDone] = React.useState(false);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const key = params.get("key");
    if (!key) {
      setStatus("Missing verification key.");
      return;
    }
    verifyEmail(key)
      .then(() => {
        setStatus("Email confirmed. You can sign in.");
        setDone(true);
        sessionStorage.setItem("auth_notice", "Email confirmed. Please sign in.");
      })
      .catch(() => {
        setStatus("Email confirmation failed. Please request a new link.");
      });
  }, []);

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <h2>Email Verification</h2>
        <p className="meta">{status}</p>
        {done ? (
          <button
            className="auth-button"
            onClick={() => {
              window.history.replaceState({}, "", "/");
              window.location.reload();
            }}
          >
            Go to Sign In
          </button>
        ) : null}
      </div>
    </div>
  );
}

type AuthMode = "login" | "register";

type AuthScreenProps = {
  mode: AuthMode;
  username: string;
  email: string;
  password: string;
  password2: string;
  embedded?: boolean;
  onGuest: () => void;
  onModeChange: (mode: AuthMode) => void;
  onChange: (field: "username" | "email" | "password" | "password2", value: string) => void;
  onPasswordLogin: () => void;
  onRegister: () => void;
  onLoginError: (message: string) => void;
};

function AuthScreen({
  mode,
  username,
  email,
  password,
  password2,
  embedded,
  onGuest,
  onModeChange,
  onChange,
  onPasswordLogin,
  onRegister,
  onLoginError
}: AuthScreenProps) {
  const wrapperClass = embedded ? "auth-card auth-card-embedded" : "auth-card";
  return (
    <div className={embedded ? undefined : "auth-shell"}>
      <div className={wrapperClass}>
        <h2>Secure Access</h2>
        <p className="meta">
          Sign in to access explainable decision intelligence and audit trails.
        </p>
        <div className="auth-toggle">
          <button
            className={`tab ${mode === "login" ? "active" : ""}`}
            onClick={() => {
              onModeChange("login");
              onLoginError("");
            }}
            type="button"
          >
            Sign In
          </button>
          <button
            className={`tab ${mode === "register" ? "active" : ""}`}
            onClick={() => {
              onModeChange("register");
              onLoginError("");
            }}
            type="button"
          >
            Create Account
          </button>
        </div>
        <div className="auth-form">
          <label className="control">
            Username
            <input value={username} onChange={(e) => onChange("username", e.target.value)} />
          </label>
          {mode === "register" ? (
            <label className="control">
              Email
              <input value={email} onChange={(e) => onChange("email", e.target.value)} />
            </label>
          ) : null}
          <label className="control">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => onChange("password", e.target.value)}
            />
          </label>
          {mode === "register" ? (
            <label className="control">
              Confirm password
              <input
                type="password"
                value={password2}
                onChange={(e) => onChange("password2", e.target.value)}
              />
            </label>
          ) : null}
          {mode === "login" ? (
            <button className="auth-button" onClick={onPasswordLogin}>
              Sign In
            </button>
          ) : (
            <button className="auth-button" onClick={onRegister}>
              Create Account
            </button>
          )}
        </div>
        <div className="auth-divider">or continue with</div>
        <div className="auth-actions">
          {(Object.keys(OAUTH_CONFIG) as OAuthProvider[]).map((provider) => (
            <button
              key={provider}
              className="auth-button secondary"
              onClick={() => {
                try {
                  startOAuth(provider);
                } catch (err) {
                  onLoginError((err as Error).message);
                }
              }}
            >
              {OAUTH_CONFIG[provider].label}
            </button>
          ))}
        </div>
        <button className="auth-button secondary" onClick={onGuest} type="button">
          Continue as Guest
        </button>
        <div className="notice">
          This workspace stores decisions and reasoning traces. Authentication is required.
        </div>
      </div>
    </div>
  );
}

function App() {
  const [events, setEvents] = React.useState<EventItem[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>("Search");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState(3);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usingMock, setUsingMock] = useState(false);
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authUsername, setAuthUsername] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authPassword2, setAuthPassword2] = useState("");
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [guestAccess, setGuestAccess] = useState<boolean>(false);

  const [searchResults, setSearchResults] = useState<SearchResponse | null>(null);
  const [decisionResults, setDecisionResults] = useState<DecisionResponse | null>(null);
  const [simulateResults, setSimulateResults] = useState<SimulateResponse | null>(null);
  const [replicateResults, setReplicateResults] = useState<ReplicateResponse | null>(null);
  const [captureResults, setCaptureResults] = useState<CaptureResponse | null>(null);

  const [replicateIds, setReplicateIds] = useState("");
  const [retrospective, setRetrospective] = useState("");
  const [options, setOptions] = useState<OptionDraft[]>([
    { label: "Group A", idsText: "689, 685" },
    { label: "Group B", idsText: "691" }
  ]);

  const [selectedDNA, setSelectedDNA] = useState<number[]>([]);

  React.useEffect(() => {
    let mounted = true;
    fetchEvents()
      .then((data) => {
        if (!mounted) return;
        setEvents(data);
        const planned = data.find((event) => !event.is_completed);
        setSelectedId(planned?.id ?? data[0]?.id ?? null);
      })
      .catch(() => {
        setUsingMock(true);
        setEvents([mockEvent]);
        setSelectedId(mockEvent.id);
      });
    return () => {
      mounted = false;
    };
  }, []);


  React.useEffect(() => {
    const notice = sessionStorage.getItem("auth_notice");
    if (notice) {
      setAuthNotice(notice);
      sessionStorage.removeItem("auth_notice");
    }
  }, []);

  React.useEffect(() => {
    if (authenticated) {
      setAuthError(null);
    }
  }, [authenticated]);

  const selectedEvent = useMemo(
    () => events.find((event) => event.id === selectedId) ?? null,
    [events, selectedId]
  );

  const plannedEvents = events.filter((event) => !event.is_completed);
  const completedEvents = events.filter((event) => event.is_completed);

  function storeTokens(payload: { access?: string; refresh?: string; key?: string }) {
    if (payload.access) {
      localStorage.setItem("access_token", payload.access);
    } else if (payload.key) {
      localStorage.setItem("access_token", payload.key);
    }
    if (payload.refresh) {
      localStorage.setItem("refresh_token", payload.refresh);
    }
  }


  async function handlePasswordLogin() {
    setAuthError(null);
    try {
      const data = await loginUser(authUsername, authPassword);
      storeTokens(data);
      setAuthenticated(true);
    } catch (err) {
      setAuthError((err as Error).message || "Login failed.");
    }
  }

  async function handleRegister() {
    setAuthError(null);
    setAuthNotice(null);
    if (authPassword !== authPassword2) {
      setAuthError("Passwords do not match.");
      return;
    }
    try {
      await registerUser(authUsername, authEmail, authPassword, authPassword2);
      setAuthMode("login");
      setAuthPassword("");
      setAuthPassword2("");
      setAuthNotice("Registration успешна. Проверьте почту и подтвердите email.");
    } catch (err) {
      setAuthError((err as Error).message || "Registration failed.");
    }
  }

  async function handleSearch() {
    if (!selectedId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await searchDNA(selectedId, query);
      setSearchResults(data);
      setUsingMock(false);
    } catch (err) {
      setUsingMock(true);
      setSearchResults(mockSearch);
      setError("Backend unavailable. Showing mocked intelligence.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDecision() {
    if (!selectedId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await decideDNA(selectedId, topK, query);
      setDecisionResults(data);
      setUsingMock(false);
    } catch (err) {
      setUsingMock(true);
      setDecisionResults(mockDecision);
      setError("Backend unavailable. Showing mocked decision output.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulate() {
    if (!selectedId) return;
    setLoading(true);
    setError(null);
    try {
      const payload = options.map((option) => ({
        label: option.label || "Option",
        dna_record_ids: parseIds(option.idsText)
      }));
      const data = await simulateDNA(selectedId, payload);
      setSimulateResults(data);
      setUsingMock(false);
    } catch (err) {
      setUsingMock(true);
      setSimulateResults(mockSimulate);
      setError("Backend unavailable. Showing mocked simulation.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDownloadReport() {
    if (!selectedId) return;
    setLoading(true);
    setError(null);
    try {
      const payload = options.map((option) => ({
        label: option.label || "Option",
        dna_record_ids: parseIds(option.idsText)
      }));
      const blob = await downloadDecisionReport(selectedId, payload);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeTitle = (selectedEvent?.title ?? "decision-report")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      link.href = url;
      link.download = `${safeTitle || "decision-report"}-${selectedId}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError("Failed to download PDF report.");
    } finally {
      setLoading(false);
    }
  }

  async function handleReplicate() {
    if (!selectedId) return;
    setLoading(true);
    setError(null);
    try {
      const ids = parseIds(replicateIds);
      const data = await replicateDNA(selectedId, ids);
      setReplicateResults(data);
      setUsingMock(false);
    } catch (err) {
      setUsingMock(true);
      setReplicateResults({
        usages: [
          {
            id: 1,
            target_event: selectedId,
            dna_record: 689,
            adaptation_notes: "WARNING: This insight performed poorly in past events (avg 2.5/10 from 2 ratings). Use with caution.\nAdaptation steps go here.",
            efficiency_score: null,
            dna_record_title: "Staggered registration slots",
            dna_record_category: "LOGISTICS",
            original_impact: "Reduced entry queues by 35%"
          }
        ]
      });
      setError("Backend unavailable. Showing mocked replication output.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCapture() {
    if (!selectedId || !retrospective.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await captureDNA(selectedId, retrospective);
      setCaptureResults(data);
      setUsingMock(false);
    } catch (err) {
      setUsingMock(true);
      setCaptureResults(mockCapture);
      setError("Backend unavailable. Showing mocked capture output.");
    } finally {
      setLoading(false);
    }
  }

  function toggleSelected(id: number) {
    setSelectedDNA((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function renderRecord(record: DNARecord) {
    return (
      <Card key={record.id}>
        <div className="card-head">
          <div>
            <h4>{record.title}</h4>
            <div className="meta">{record.category} • {record.source_context}</div>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={selectedDNA.includes(record.id)}
              onChange={() => toggleSelected(record.id)}
            />
            Select
          </label>
        </div>
        <div className="grid two">
          <div>
            <div className={statusClass(record.explanation?.status)}>
              {record.explanation?.status ?? "NEUTRAL"}
            </div>
            <div className="meta">Score: {(record.explanation?.score ?? 0).toFixed(2)}</div>
          </div>
          <div className="meta">Confidence: {record.confidence}</div>
          <div className="meta">Avg score: {record.avg_score ?? "—"}</div>
          <div className="meta">Ratings: {record.rated_count}</div>
        </div>
        <div className="impact">
          <span>Impact</span>
          <strong>{record.impact_metric}</strong>
        </div>
        <Collapsible title="Why this?">
          <div>
            <strong>Reasons</strong>
            <ul className="list">
              {record.explanation?.reasons?.map((reason) => (
                <li key={reason.code}>{reason.message}</li>
              ))}
            </ul>
          </div>
          {record.explanation?.risk_flags?.length ? (
            <div>
              <strong>Risk flags</strong>
              <ul className="list">
                {record.explanation.risk_flags.map((risk) => (
                  <li key={risk.code}>{risk.message}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <blockquote>{record.evidence_snippet}</blockquote>
        </Collapsible>
      </Card>
    );
  }

  const isAuthCallback = window.location.pathname === "/auth/callback";
  const isVerifyEmail = window.location.pathname === "/auth/verify";
  if (!authenticated && isAuthCallback) {
    return <AuthCallback onDone={() => setAuthenticated(true)} />;
  }
  if (!authenticated && isVerifyEmail) {
    return <VerifyEmail />;
  }

  if (!authenticated && !guestAccess) {
    return (
      <div className="app">
        <header className="header">
          <div className="title">Event DNA Engine</div>
          <div className="subtitle">Explainable decisions for event planning</div>
        </header>
        {!authenticated && authError ? <div className="warning">{authError}</div> : null}
        {authNotice ? (
          <div className={`notice ${authNotice.toLowerCase().includes("confirmed") ? "success" : ""}`}>
            {authNotice}
          </div>
        ) : null}
        <AuthScreen
          mode={authMode}
          username={authUsername}
          email={authEmail}
          password={authPassword}
          password2={authPassword2}
          onGuest={() => setGuestAccess(true)}
          onModeChange={setAuthMode}
          onChange={(field, value) => {
            if (field === "username") setAuthUsername(value);
            if (field === "email") setAuthEmail(value);
            if (field === "password") setAuthPassword(value);
            if (field === "password2") setAuthPassword2(value);
          }}
          onPasswordLogin={handlePasswordLogin}
          onRegister={handleRegister}
          onLoginError={setAuthError}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <div className="title">Event DNA Engine</div>
        <div className="subtitle">Explainable decisions for event planning</div>
        <div className="event-card">
          <div>
            <h3>{selectedEvent?.title ?? "Select a target event"}</h3>
            <p className="meta">{selectedEvent?.description ?? ""}</p>
          </div>
          <div className="event-meta">
            <Chip label={selectedEvent?.event_format ?? "—"} />
            <Chip label={`${selectedEvent?.attendees_count ?? "—"} attendees`} />
            <Chip label={selectedEvent?.is_completed ? "Completed" : "Planned"} />
          </div>
        </div>
        <div className="controls">
          <label className="control">
            Planned event
            <select
              value={selectedId ?? ""}
              onChange={(event) => setSelectedId(Number(event.target.value))}
            >
              {plannedEvents.length ? (
                plannedEvents.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.title} ({event.event_format}, {event.attendees_count})
                  </option>
                ))
              ) : (
                <option value={mockEvent.id}>{mockEvent.title}</option>
              )}
            </select>
          </label>
          <label className="control">
            Search query
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search experience, e.g. transfer" />
          </label>
          <label className="control">
            Top K
            <input
              type="number"
              min={1}
              max={10}
              value={topK}
              onChange={(event) => setTopK(Number(event.target.value))}
            />
          </label>
          <div className="control actions">
            <button className="secondary" onClick={() => {
              setSearchResults(null);
              setDecisionResults(null);
              setSimulateResults(null);
              setReplicateResults(null);
              setCaptureResults(null);
            }}>Reset</button>
            {authenticated ? (
              <button
                className="secondary"
                onClick={() => {
                  localStorage.removeItem("access_token");
                  localStorage.removeItem("refresh_token");
                  setAuthenticated(false);
                  setGuestAccess(false);
                }}
              >
                Log out
              </button>
            ) : (
              <button className="secondary" onClick={() => setGuestAccess(false)}>
                Sign in
              </button>
            )}
          </div>
        </div>
        {usingMock ? (
          <div className="notice">Backend not reachable. Mocked intelligence is displayed.</div>
        ) : null}
        {!authenticated ? (
          <div className="notice">
            Guest mode enabled. You can explore the system, but decisions and history are not tied to a user.
          </div>
        ) : null}
        {error ? <div className="warning">{error}</div> : null}
        {authError ? <div className="warning">{authError}</div> : null}
        {authNotice ? (
          <div className={`notice ${authNotice.toLowerCase().includes("confirmed") ? "success" : ""}`}>
            {authNotice}
          </div>
        ) : null}
      </header>

      <main className="main">
        <div className="tabs">
          {(authenticated ? AUTH_TABS : GUEST_TABS).map((tab) => (
            <button
              key={tab}
              className={`tab ${activeTab === tab ? "active" : ""}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {activeTab === "Search" ? (
          <section className="panel grid">
            <SectionHeader
              title="Search & Decision"
              subtitle="Find prior experience, inspect explanations, and select DNA for simulation."
            />
            <div className="toolbar">
              <button onClick={handleSearch} disabled={loading || !selectedId}>Run Search</button>
              <button className="secondary" onClick={handleDecision} disabled={loading || !selectedId}>Run Decision</button>
            </div>
            <div className="layout-two">
              <div className="grid">
                {searchResults?.results?.length ? (
                  searchResults.results.map(renderRecord)
                ) : (
                  <div className="notice">No DNA found yet. Run search to see recommendations.</div>
                )}
              </div>
              <aside className="panel inset">
                <h4>System verdict</h4>
                {decisionResults ? (
                  <div className="grid">
                    <div className={decisionResults.recommendation.risky ? "badge risky" : "badge recommended"}>
                      {decisionResults.recommendation.risky ? "RISKY" : "RECOMMENDED"}
                    </div>
                    <div className="meta">Winner ID: {decisionResults.recommendation.winner_id ?? "—"}</div>
                    <div>
                      <strong>Why selected</strong>
                      <ul className="list">
                        {decisionResults.recommendation.why.map((item, index) => (
                          <li key={`why-${index}`}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    {decisionResults.recommendation.tradeoffs.length ? (
                      <div>
                        <strong>Tradeoffs</strong>
                        <ul className="list">
                          {decisionResults.recommendation.tradeoffs.map((item, index) => (
                            <li key={`trade-${index}`}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="notice">Run Decision to see the system verdict.</div>
                )}
                {selectedDNA.length ? (
                  <div>
                    <strong>Selected DNA</strong>
                    <div className="chips">
                      {selectedDNA.map((id) => (
                        <Chip key={id} label={`#${id}`} />
                      ))}
                    </div>
                  </div>
                ) : null}
              </aside>
            </div>
          </section>
        ) : null}

        {activeTab === "Decision" ? (
          <section className="panel grid">
            <SectionHeader
              title="Decision Details"
              subtitle="Ranked candidates with reasons, risks, and evidence."
            />
            <div className="toolbar">
              <button onClick={handleDecision} disabled={loading || !selectedId}>Run Decision</button>
            </div>
            {decisionResults ? (
              <div className="grid">
                <Card>
                  <h4>Recommendation</h4>
                  <div className={decisionResults.recommendation.risky ? "badge risky" : "badge recommended"}>
                    {decisionResults.recommendation.risky ? "RISKY" : "RECOMMENDED"}
                  </div>
                  <div className="meta">Winner ID: {decisionResults.recommendation.winner_id ?? "—"}</div>
                  <div>
                    <strong>Why</strong>
                    <ul className="list">
                      {decisionResults.recommendation.why.map((item, index) => (
                        <li key={`why-${index}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </Card>
                {decisionResults.candidates.map(renderRecord)}
              </div>
            ) : (
              <div className="notice">Run Decision to see top recommendations.</div>
            )}
          </section>
        ) : null}

        {activeTab === "Simulate" ? (
          <section className="panel grid">
            <SectionHeader
              title="Simulate Strategies"
              subtitle="Compare alternative DNA bundles and audit the decision trail."
            />
            <div className="layout-two">
              <div className="grid">
                {options.map((option, index) => (
                  <Card key={`${option.label}-${index}`}>
                    <label className="control">
                      Group label
                      <input
                        value={option.label}
                        onChange={(event) => {
                          const next = [...options];
                          next[index].label = event.target.value;
                          setOptions(next);
                        }}
                      />
                    </label>
                    <label className="control">
                      DNA record IDs
                      <textarea
                        value={option.idsText}
                        onChange={(event) => {
                          const next = [...options];
                          next[index].idsText = event.target.value;
                          setOptions(next);
                        }}
                      />
                    </label>
                    <button
                      className="secondary"
                      onClick={() => setOptions(options.filter((_, idx) => idx !== index))}
                    >
                      Remove group
                    </button>
                  </Card>
                ))}
                <div className="toolbar">
                  <button
                    className="secondary"
                    onClick={() => setOptions([...options, { label: "Group", idsText: "" }])}
                  >
                    Add group
                  </button>
                  <button onClick={handleSimulate} disabled={loading || !selectedId}>Run Simulation</button>
                  <button
                    className="secondary"
                    onClick={handleDownloadReport}
                    disabled={loading || !selectedId}
                  >
                    Download PDF
                  </button>
                </div>
              </div>
              <div className="grid">
                {simulateResults ? (
                  <>
                    <Card>
                      <h4>Decision trace</h4>
                      <div className="trace">
                        {simulateResults.decision_trace?.map((line, index) => (
                          <div key={`trace-${index}`}>{line}</div>
                        ))}
                      </div>
                    </Card>
                    {simulateResults.ranked_groups?.map((group) => (
                      <Card key={group.label}>
                        <div className="grid two">
                          <div>
                            <h4>{group.label}</h4>
                            <div className={statusClass(group.group_status)}>{group.group_status}</div>
                            <div className="meta">Group score: {group.group_score.toFixed(2)}</div>
                            <div className="meta">Base score: {group.base_score.toFixed(2)}</div>
                          </div>
                          <div>
                            <div className="meta">Hard risks: {group.hard_risky_count}</div>
                            <div className="meta">Soft risks: {group.soft_risky_count}</div>
                            <div className="meta">Coverage: {group.coverage.join(", ") || "—"}</div>
                          </div>
                        </div>
                        <div className="trace">
                          {group.group_trace.map((line, idx) => (
                            <div key={`${group.label}-trace-${idx}`}>{line}</div>
                          ))}
                        </div>
                        <div className="chips">
                          {group.coverage.map((item) => (
                            <Chip key={`${group.label}-${item}`} label={item} />
                          ))}
                        </div>
                      </Card>
                    ))}
                    {simulateResults.winner ? (
                      <Card>
                        <h4>Winner</h4>
                        <div className={simulateResults.winner.risky ? "badge risky" : "badge recommended"}>
                          {simulateResults.winner.risky ? "RISKY" : "RECOMMENDED"}
                        </div>
                        <div className="meta">{simulateResults.winner.label}</div>
                        <div className="meta">Score: {simulateResults.winner.score.toFixed(2)}</div>
                      </Card>
                    ) : null}
                  </>
                ) : (
                  <div className="notice">Run simulation to compare strategies.</div>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === "Capture" ? (
          <section className="panel grid">
            <SectionHeader
              title="Capture DNA"
              subtitle="Turn retrospective notes into reusable DNA insights."
            />
            <label className="control">
              Completed event
              <select
                value={selectedId ?? ""}
                onChange={(event) => setSelectedId(Number(event.target.value))}
              >
                {completedEvents.length ? (
                  completedEvents.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.title} ({event.event_format}, {event.attendees_count})
                    </option>
                  ))
                ) : (
                  <option value={mockEvent.id}>No completed events</option>
                )}
              </select>
            </label>
            <label className="control">
              Retrospective input
              <textarea
                value={retrospective}
                onChange={(event) => setRetrospective(event.target.value)}
                placeholder="Summarize what happened, what worked, and what failed..."
              />
            </label>
            <button onClick={handleCapture} disabled={loading || !selectedId}>Capture DNA</button>
            {captureResults ? (
              <div className="grid">
                <div className="notice">
                  Processed: {captureResults.processed_records} · Skipped: {captureResults.skipped_count}
                </div>
                {captureResults.records.map(renderRecord)}
              </div>
            ) : (
              <div className="notice">Add a retrospective and capture DNA insights.</div>
            )}
          </section>
        ) : null}

        {activeTab === "Replicate" ? (
          <section className="panel grid">
            <SectionHeader
              title="Replicate DNA"
              subtitle="Adapt prior DNA insights to the current event context."
            />
            <label className="control">
              DNA Record IDs
              <textarea value={replicateIds} onChange={(event) => setReplicateIds(event.target.value)} />
            </label>
            <button onClick={handleReplicate} disabled={loading || !selectedId}>Generate Adaptation</button>
            {replicateResults ? (
              <div className="grid">
                {replicateResults.usages.map((usage) => (
                  <Card key={usage.id}>
                    <div className="meta">{usage.dna_record_category}</div>
                    <strong>{usage.dna_record_title}</strong>
                    <div className={usage.adaptation_notes.startsWith("WARNING") ? "warning" : "notice"}>
                      {usage.adaptation_notes}
                    </div>
                    <div className="meta">Impact: {usage.original_impact}</div>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="notice">Provide DNA IDs and run replicate to see adaptation.</div>
            )}
          </section>
        ) : null}
      </main>

      <footer className="footer">
        Event DNA Engine · Explainable decision intelligence
      </footer>
    </div>
  );
}

export default App;
