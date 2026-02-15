export type EventItem = {
  id: number;
  title: string;
  description: string;
  event_format: "OFFLINE" | "ONLINE" | "HYBRID";
  attendees_count: number;
  date: string;
  is_completed: boolean;
};

export type Explanation = {
  recommended: boolean;
  status: "RECOMMENDED" | "NEUTRAL" | "RISKY";
  score: number;
  reasons: { code: string; message: string }[];
  risk_flags: { code: string; message: string }[];
};

export type DNARecord = {
  id: number;
  source_event: number;
  category: string;
  title: string;
  core_instruction: string;
  impact_metric: string;
  confidence: string;
  evidence_snippet: string;
  source_context: string;
  avg_score: number | null;
  rated_count: number;
  explanation: Explanation;
};

export type SearchResponse = {
  results: DNARecord[];
};

export type DecisionResponse = {
  candidates: DNARecord[];
  recommendation: {
    winner_id: number | null;
    risky: boolean;
    why: string[];
    tradeoffs: string[];
  };
};

export type SimulateGroup = {
  label: string;
  dna_record_ids: number[];
  items: Array<{
    id: number;
    title: string;
    category: string;
    impact_metric: string;
    confidence: string;
    evidence_snippet: string;
    avg_score: number | null;
    rated_count: number;
    explanation: Explanation;
  }>;
  score: number;
  base_score: number;
  group_status: "RECOMMENDED" | "NEUTRAL" | "RISKY";
  group_score: number;
  risky_count: number;
  hard_risky_count: number;
  soft_risky_count: number;
  coverage: string[];
  distinct_categories_count: number;
  group_trace: string[];
};

export type SimulateResponse = {
  options: SimulateGroup[];
  ranked_groups: SimulateGroup[];
  winner: { label: string; score: number; risky: boolean } | null;
  decision_trace: string[];
};

export type ReplicateUsage = {
  id: number;
  target_event: number;
  dna_record: number;
  adaptation_notes: string;
  efficiency_score: number | null;
  dna_record_title: string;
  dna_record_category: string;
  original_impact: string;
};

export type ReplicateResponse = {
  usages: ReplicateUsage[];
};

export type CaptureResponse = {
  processed_records: number;
  skipped_count: number;
  records: DNARecord[];
};
