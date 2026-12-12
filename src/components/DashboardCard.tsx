import type { ReactNode } from "react";

export function DashboardCard({ title, value, description, action }: {
  title: string;
  value: ReactNode;
  description: ReactNode;
  action: ReactNode;
}) {
  return (
    <div className="card dashboard-card">
      <div className="dashboard-label">{title}</div>
      <div className="dashboard-value">{value}</div>
      <div className="dashboard-description">{description}</div>
      <div className="dashboard-action">{action}</div>
    </div>
  );
}
