import React from "react";

type TabButtonProps = {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
};

export function TabButton({ active, onClick, children }: TabButtonProps) {
  return (
    <button
      className={`dm-tab ${active ? "dm-tab-active" : ""}`}
      type="button"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
