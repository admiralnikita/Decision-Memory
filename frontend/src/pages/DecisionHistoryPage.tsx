import React from "react";
import { SectionHeader } from "../components/SectionHeader";
import { DataTable } from "../components/DataTable";
import { Card } from "../components/Card";

type DecisionHistoryPageProps = {
  columns: string[];
  rows: Array<Array<React.ReactNode>>;
};

export function DecisionHistoryPage({ columns, rows }: DecisionHistoryPageProps) {
  return (
    <section className="dm-section">
      <SectionHeader
        title="Decision history"
        subtitle="Track past decisions, reuse frequency, and performance outcomes."
      />
      <Card>
        <DataTable columns={columns} rows={rows} />
      </Card>
    </section>
  );
}
