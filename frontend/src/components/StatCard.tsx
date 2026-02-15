import React from "react";
import { Card } from "./Card";

type StatCardProps = {
  label: string;
  value: string;
};

export function StatCard({ label, value }: StatCardProps) {
  return (
    <Card className="dm-stat-card">
      <div className="dm-stat-label">{label}</div>
      <div className="dm-stat-value">{value}</div>
    </Card>
  );
}
