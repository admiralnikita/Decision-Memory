import React from "react";

type WarningBannerProps = {
  title: string;
  description: string;
};

export function WarningBanner({ title, description }: WarningBannerProps) {
  return (
    <div className="dm-warning">
      <div className="dm-warning-title">
        <WarningIcon />
        {title}
      </div>
      <div className="dm-warning-description">{description}</div>
    </div>
  );
}

function WarningIcon() {
  return (
    <svg
      className="dm-icon-warning"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 3.5L2.5 20h19L12 3.5zm0 5.5c.4 0 .7.3.7.7v5.1c0 .4-.3.7-.7.7s-.7-.3-.7-.7V9.7c0-.4.3-.7.7-.7zm0 8.7a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8z"
        fill="currentColor"
      />
    </svg>
  );
}
