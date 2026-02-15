import React, { useMemo, useState } from "react";
import "./decision-memory.css";
import { PageShell } from "./components/PageShell";
import { SectionHeader } from "./components/SectionHeader";
import { TabButton } from "./components/TabButton";
import { StatusBadge } from "./components/StatusBadge";
import { StatCard } from "./components/StatCard";
import { DataTable } from "./components/DataTable";
import { Card } from "./components/Card";
import { WarningBanner } from "./components/WarningBanner";
import { DecisionOverviewPage } from "./pages/DecisionOverviewPage";
import { DecisionHistoryPage } from "./pages/DecisionHistoryPage";
import { DecisionSimulatePage } from "./pages/DecisionSimulatePage";

type TabKey = "overview" | "history" | "simulate";

const mockTarget = {
  id: 26,
  title: "Q2 Checkout Experiment",
  type: "Feature Launch",
  scale: "Medium",
  format: "Online",
  owner: "Growth PM",
  status: "Planning"
};

const mockSummary = [
  { label: "Decisions evaluated", value: "18" },
  { label: "Risk warnings", value: "4" },
  { label: "Avg performance", value: "7.1 / 10" },
  { label: "Reuse rate", value: "63%" }
];

const mockHistory = [
  {
    title: "Staggered rollout for new pricing",
    category: "Pricing",
    avgScore: 8.1,
    reuseCount: 6,
    status: "OK"
  },
  {
    title: "Single-step KYC flow",
    category: "Compliance",
    avgScore: 3.2,
    reuseCount: 4,
    status: "RISKY"
  },
  {
    title: "Live demo during onboarding",
    category: "Activation",
    avgScore: 6.7,
    reuseCount: 3,
    status: "OK"
  }
];

const mockSimulation = {
  winner: {
    label: "Plan B",
    score: 0.82,
    status: "RECOMMENDED"
  },
  groups: [
    {
      label: "Plan A",
      status: "NEUTRAL",
      score: 0.61,
      coverage: ["Pricing", "Activation"],
      hardRisks: 1,
      softRisks: 1
    },
    {
      label: "Plan B",
      status: "RECOMMENDED",
      score: 0.82,
      coverage: ["Pricing", "Activation", "Compliance"],
      hardRisks: 0,
      softRisks: 1
    },
    {
      label: "Plan C",
      status: "RISKY",
      score: 0.44,
      coverage: ["Compliance"],
      hardRisks: 2,
      softRisks: 0
    }
  ]
};

export function DecisionMemoryApp() {
  const [activeTab, setActiveTab] = useState<TabKey>("overview");

  const tableRows = useMemo(
    () =>
      mockHistory.map((item) => [
        item.title,
        item.category,
        `${item.avgScore.toFixed(1)} / 10`,
        String(item.reuseCount),
        <StatusBadge key={`${item.title}-status`} status={item.status} />
      ]),
    []
  );

  return (
    <PageShell>
      <div className="dm-header">
        <div>
          <div className="dm-eyebrow">Decision Memory Platform</div>
          <h1>Decision Planning Console</h1>
          <p className="dm-subtitle">
            Make product decisions with context, risks, and evidence from past outcomes.
          </p>
        </div>
        <Card className="dm-target-card">
          <div className="dm-target-label">Decision Context</div>
          <div className="dm-target-title">{mockTarget.title}</div>
          <div className="dm-target-meta">
            <span>{mockTarget.type}</span>
            <span>{mockTarget.scale}</span>
            <span>{mockTarget.format}</span>
          </div>
          <div className="dm-target-footer">
            <span>Owner: {mockTarget.owner}</span>
            <StatusBadge status={mockTarget.status.toUpperCase()} />
          </div>
        </Card>
      </div>

      <div className="dm-tabs">
        <TabButton active={activeTab === "overview"} onClick={() => setActiveTab("overview")}>
          Overview
        </TabButton>
        <TabButton active={activeTab === "history"} onClick={() => setActiveTab("history")}>
          Decision History
        </TabButton>
        <TabButton active={activeTab === "simulate"} onClick={() => setActiveTab("simulate")}>
          Simulate Options
        </TabButton>
      </div>

      {activeTab === "overview" ? (
        <DecisionOverviewPage summary={mockSummary} />
      ) : null}

      {activeTab === "history" ? (
        <DecisionHistoryPage
          rows={tableRows}
          columns={["Decision", "Category", "Avg score", "Reuse count", "Risk"]}
        />
      ) : null}

      {activeTab === "simulate" ? (
        <DecisionSimulatePage simulation={mockSimulation} />
      ) : null}

      <section className="dm-section">
        <SectionHeader
          title="Risk Watchlist"
          subtitle="Decisions that consistently underperformed. Review before reuse."
        />
        <WarningBanner
          title="High-risk decisions detected"
          description="2 decisions have an average score below 4.0. Avoid reuse without mitigation."
        />
        <DataTable
          columns={["Decision", "Category", "Avg score", "Reuse count", "Risk"]}
          rows={tableRows.filter((row) => String(row[4]).includes("RISKY"))}
        />
      </section>
    </PageShell>
  );
}
