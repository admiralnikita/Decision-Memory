import React from "react";
import { SectionHeader } from "../components/SectionHeader";
import { StatCard } from "../components/StatCard";
import { Card } from "../components/Card";
import { StatusBadge } from "../components/StatusBadge";

type SummaryItem = {
  label: string;
  value: string;
};

type DecisionOverviewPageProps = {
  summary: SummaryItem[];
};

export function DecisionOverviewPage({ summary }: DecisionOverviewPageProps) {
  return (
    <section className="dm-section">
      <SectionHeader
        title="Operational overview"
        subtitle="Current decision context, system confidence, and performance signals."
      />
      <div className="dm-grid dm-grid-4">
        {summary.map((item) => (
          <StatCard key={item.label} label={item.label} value={item.value} />
        ))}
      </div>

      <div className="dm-grid dm-grid-2 dm-space-top">
        <Card>
          <div className="dm-card-title">System recommendation</div>
          <div className="dm-card-row">
            <div className="dm-card-metric">Plan B</div>
            <StatusBadge status="RECOMMENDED" />
          </div>
          <p className="dm-muted">
            Selected because it balances pricing impact and activation lift without introducing compliance risk.
          </p>
        </Card>
        <Card>
          <div className="dm-card-title">Top risk</div>
          <div className="dm-card-row">
            <div className="dm-card-metric">Single-step KYC flow</div>
            <StatusBadge status="RISKY" />
          </div>
          <p className="dm-muted">
            Historically caused abandonment spikes. Require mitigation before reuse.
          </p>
        </Card>
      </div>
    </section>
  );
}
