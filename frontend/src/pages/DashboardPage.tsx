import React from "react";
import { SectionHeader } from "../components/SectionHeader";
import { StatCard } from "../components/StatCard";
import { Card } from "../components/Card";
import { StatusBadge } from "../components/StatusBadge";
import { DataTable } from "../components/DataTable";

type DashboardPageProps = {
  summary: Array<{ label: string; value: string }>;
  warnings: Array<{
    decision: string;
    category: string;
    avgScore: string;
    status: string;
  }>;
  contexts: Array<{
    title: string;
    owner: string;
    status: string;
    updated: string;
  }>;
};

export function DashboardPage({ summary, warnings, contexts }: DashboardPageProps) {
  return (
    <section className="dm-section">
      <SectionHeader
        title="Decision overview"
        subtitle="Monitor reuse, risk flags, and effectiveness across recent work."
      />
      <div className="dm-grid dm-grid-3">
        {summary.map((item) => (
          <StatCard key={item.label} label={item.label} value={item.value} />
        ))}
      </div>

      <div className="dm-space-top dm-grid dm-grid-2">
        <Card>
          <SectionHeader
            title="Recent Decision Warnings"
            subtitle="High-risk decisions that require review before reuse."
          />
          <DataTable
            columns={["Decision", "Category", "Avg score", "Risk"]}
            rows={warnings.map((warning, index) => [
              warning.decision,
              warning.category,
              warning.avgScore,
              <StatusBadge key={`warning-${index}`} status={warning.status} />
            ])}
          />
        </Card>
        <Card>
          <SectionHeader
            title="Recent Decision Contexts"
            subtitle="Latest planning contexts and their status."
          />
          <DataTable
            columns={["Context", "Owner", "Status", "Updated"]}
            rows={contexts.map((context, index) => [
              context.title,
              context.owner,
              <StatusBadge key={`context-${index}`} status={context.status} />,
              context.updated
            ])}
          />
        </Card>
      </div>
    </section>
  );
}
