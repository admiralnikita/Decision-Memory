import React from "react";

type PageShellProps = {
  children: React.ReactNode;
};

export function PageShell({ children }: PageShellProps) {
  return <div className="dm-shell">{children}</div>;
}
