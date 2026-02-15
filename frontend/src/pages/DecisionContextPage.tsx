import React from "react";
import { SectionHeader } from "../components/SectionHeader";
import { Card } from "../components/Card";
import { StatusBadge } from "../components/StatusBadge";
import { DataTable } from "../components/DataTable";
import { WarningBanner } from "../components/WarningBanner";

type DecisionContextPageProps = {
  title: string;
  description: string;
  decisionType: string;
  status: "PLANNING" | "COMPLETED";
  pastDecisions: Array<Array<React.ReactNode>>;
  warnings: Array<{ title: string; description: string }>;
  selectedDecisions: Array<Array<React.ReactNode>>;
};

export function DecisionContextPage({
  title,
  description,
  decisionType,
  status,
  pastDecisions,
  warnings,
  selectedDecisions
}: DecisionContextPageProps) {
  return (
    <section className="dm-section">
      <SectionHeader
        title="Decision Context"
        subtitle="Review historical performance and risks before executing this decision."
      />
      <div className="dm-grid dm-grid-2">
        <Card>
          <div className="dm-card-title">Decision details</div>
          <div className="dm-card-row">
            <div className="dm-card-metric">{title}</div>
            <StatusBadge status={status} />
          </div>
          <p className="dm-muted">{description}</p>
          <div className="dm-target-meta">
            <span>Type: {decisionType}</span>
          </div>
        </Card>
        <Card>
          <div className="dm-card-title">Checklist status</div>
          <ul className="dm-list">
            <li>Relevant past decisions reviewed</li>
            <li>Risk warnings acknowledged</li>
            <li>Selected decisions documented</li>
          </ul>
        </Card>
      </div>

      <div className="dm-space-top">
        <SectionHeader
          title="Relevant Past Decisions"
          subtitle="Use outcomes from similar contexts to reduce uncertainty."
        />
        <Card>
          <DataTable
            columns={["Decision", "Category", "Avg score", "Reuse count", "Risk"]}
            rows={pastDecisions}
          />
        </Card>
      </div>

      <div className="dm-space-top">
        <SectionHeader
          title="Warnings and Risks"
          subtitle="Flagged decisions that historically underperformed."
        />
        {warnings.length ? (
          warnings.map((warning, index) => (
            <WarningBanner
              key={`warning-${index}`}
              title={warning.title}
              description={warning.description}
            />
          ))
        ) : (
          <Card>
            <p className="dm-muted">No risk warnings detected for this context.</p>
          </Card>
        )}
      </div>

      <div className="dm-space-top">
        <SectionHeader
          title="Selected Decisions for This Context"
          subtitle="Confirm the decisions you will carry forward."
        />
        <Card>
          <DataTable
            columns={["Decision", "Category", "Confidence", "Notes"]}
            rows={selectedDecisions}
          />
        </Card>
      </div>
    </section>
  );
}
