import React from "react";
import { SectionHeader } from "../components/SectionHeader";
import { Card } from "../components/Card";
import { DataTable } from "../components/DataTable";
import { StatusBadge } from "../components/StatusBadge";

type DecisionHistoryEntry = {
  title: string;
  outcome: "SUCCESS" | "FAILED";
  avgScore: string;
  reuseCount: string;
  riskStatus: "OK" | "RISKY";
};

type DecisionHistoryTablePageProps = {
  rows: DecisionHistoryEntry[];
};

export function DecisionHistoryTablePage({ rows }: DecisionHistoryTablePageProps) {
  return (
    <section className="dm-section">
      <SectionHeader
        title="Decision history"
        subtitle="Track outcomes, reuse, and risk to build institutional memory."
      />
      <Card>
        <DataTable
          columns={[
            "Decision",
            "Outcome",
            "Avg effectiveness",
            "Reuse count",
            "Risk status"
          ]}
          rows={rows.map((item, index) => [
            item.title,
            item.outcome === "FAILED" ? "Failed" : "Success",
            item.avgScore,
            item.reuseCount,
            <StatusBadge key={`risk-${index}`} status={item.riskStatus} />
          ])}
        />
      </Card>
    </section>
  );
}
