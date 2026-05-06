export type Event = {
  id: number;
  title: string;
  description: string;
  event_type?: string;
  event_format?: string;
  attendees_count?: number;
  date?: string;
  is_completed: boolean;
};

export type DNARecord = {
  id: number;
  category: string;
  title: string;
  core_instruction: string;
  impact_metric: string;
  source_context?: string;
  explanation?: string;
  avg_score?: number | null;
  rated_count?: number;
  outcome_reviewed_count?: number;
  outcome_success_rate?: number | null;
  is_risky?: boolean;
  warning_message?: string | null;
};

export type DNAUsage = {
  id: number;
  dna_record_title: string;
  dna_record_category: string;
  original_impact: string;
  adaptation_notes: string;
  efficiency_score: number | null;
  status?: string;
  initiated_by_name?: string | null;
  initiated_at?: string | null;
  owner?: number | null;
  owner_name?: string | null;
  due_at?: string | null;
  expected_outcome_metric?: string;
  expected_outcome_target?: string;
  expected_outcome_confidence?: "LOW" | "MEDIUM" | "HIGH";
  outcome_review_date?: string | null;
  outcome_status?: "PENDING" | "SUCCESS" | "PARTIAL" | "FAILED";
  actual_outcome_summary?: string;
  lessons_learned?: string;
};

export type SearchResponse = {
  results: DNARecord[];
};

export type CaptureResponse = {
  processed_records: number;
  records: DNARecord[];
};

export type ReplicateResponse = {
  usages: DNAUsage[];
};

export type SimulationOption = {
  label: string;
  score: number;
  risky_count: number;
  explanation: string;
};

export type SimulationResponse = {
  options: SimulationOption[];
  winner: SimulationOption;
};

export type DecisionPattern = {
  pattern: string;
  category: string;
  occurrences: number;
  avg_score: number;
  risk_level: "HIGH" | "MEDIUM";
  trend?: "WORSENING" | "IMPROVING" | "STABLE" | "INSUFFICIENT_DATA";
  recent_occurrences?: number;
  trend_window_days?: number;
};

export type NotificationItem = {
  id: number;
  kind: "INVITE" | "INFO";
  title: string;
  message: string;
  data?: Record<string, any>;
  is_read: boolean;
  status?: "ACTIVE" | "RESOLVED";
  created_at: string;
  resolved_at?: string | null;
  invite?: number | null;
};
