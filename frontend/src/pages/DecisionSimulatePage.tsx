import React from "react";
import { SectionHeader } from "../components/SectionHeader";
import { Card } from "../components/Card";
import { StatusBadge } from "../components/StatusBadge";

type SimulationGroup = {
  label: string;
  status: string;
  score: number;
  coverage: string[];
  hardRisks: number;
  softRisks: number;
};

type SimulationPayload = {
  winner: { label: string; score: number; status: string };
  groups: SimulationGroup[];
};

type DecisionSimulatePageProps = {
  simulation: SimulationPayload;
};

export function DecisionSimulatePage({ simulation }: DecisionSimulatePageProps) {
  return (
    <section className="dm-section">
      <SectionHeader
        title="Simulate decision options"
        subtitle="Compare alternative decision bundles before executing."
      />
      <div className="dm-grid dm-grid-2">
        <Card>
          <div className="dm-card-title">Best option</div>
          <div className="dm-card-row">
            <div className="dm-card-metric">{simulation.winner.label}</div>
            <StatusBadge status={simulation.winner.status} />
          </div>
          <p className="dm-muted">Overall score: {simulation.winner.score.toFixed(2)}</p>
        </Card>
        <Card>
          <div className="dm-card-title">Decision guidance</div>
          <ul className="dm-list">
            <li>Prioritize coverage across pricing, activation, and compliance.</li>
            <li>Avoid high-risk KYC variants without mitigation plan.</li>
            <li>Document assumptions before launch.</li>
          </ul>
        </Card>
      </div>

      <div className="dm-grid dm-grid-3 dm-space-top">
        {simulation.groups.map((group) => (
          <Card key={group.label}>
            <div className="dm-card-row">
              <div className="dm-card-metric">{group.label}</div>
              <StatusBadge status={group.status} />
            </div>
            <div className="dm-muted">Score: {group.score.toFixed(2)}</div>
            <div className="dm-muted">Coverage: {group.coverage.join(", ")}</div>
            <div className="dm-muted">
              Hard risks: {group.hardRisks} · Soft risks: {group.softRisks}
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}
