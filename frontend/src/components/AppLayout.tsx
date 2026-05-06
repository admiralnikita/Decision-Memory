import React, { useEffect, useRef, useState } from "react";
import "./AppLayout.css";
import { useAuth } from "../decision-memory/auth/useAuth";
import { useI18n } from "../decision-memory/i18n";
import { listNotifications } from "../decision-memory/api/endpoints";

export type NavItem = {
  key: string;
  label: string;
  icon: React.ReactNode;
};

type AppLayoutProps = {
  title: string;
  subtitle?: string;
  activeKey: string;
  onNavigate?: (key: string) => void;
  children: React.ReactNode;
};

const NAV_ITEMS: NavItem[] = [
  {
    key: "dashboard",
    label: "nav.dashboard",
    icon: (
      <svg viewBox="0 0 24 24" role="presentation">
        <path d="M4 5h7v7H4zM13 5h7v11h-7zM4 14h7v5H4zM13 18h7v1h-7z" fill="currentColor" />
      </svg>
    ),
  },
  {
    key: "review",
    label: "nav.review",
    icon: (
      <svg viewBox="0 0 24 24" role="presentation">
        <path d="M5 6h14v2H5zm0 5h14v2H5zm0 5h9v2H5z" fill="currentColor" />
      </svg>
    ),
  },
  {
    key: "contexts",
    label: "nav.contexts",
    icon: (
      <svg viewBox="0 0 24 24" role="presentation">
        <path d="M5 5h14v4H5zM5 11h9v8H5zM16 11h3v8h-3z" fill="currentColor" />
      </svg>
    ),
  },
  {
    key: "history",
    label: "nav.history",
    icon: (
      <svg viewBox="0 0 24 24" role="presentation">
        <path d="M6 6h12v2H6zM6 10h12v2H6zM6 14h7v2H6z" fill="currentColor" />
      </svg>
    ),
  },
  {
    key: "patterns",
    label: "nav.patterns",
    icon: (
      <svg viewBox="0 0 24 24" role="presentation">
        <path d="M5 6h6v6H5zM13 6h6v6h-6zM5 14h6v4H5zM13 14h6v4h-6z" fill="currentColor" />
      </svg>
    ),
  },
  {
    key: "settings",
    label: "nav.settings",
    icon: (
      <svg viewBox="0 0 24 24" role="presentation">
        <path
          d="M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zm9 4.5l-2.1.7.3 2.2-2.1 1.2-1.6-1.6-2.2.6-.6 2.2h-2.4l-.6-2.2-2.2-.6-1.6 1.6-2.1-1.2.3-2.2L3 12l1.7-.8-.3-2.2 2.1-1.2 1.6 1.6 2.2-.6.6-2.2h2.4l.6 2.2 2.2.6 1.6-1.6 2.1 1.2-.3 2.2L21 12z"
          fill="currentColor"
        />
      </svg>
    ),
  },
];

export function AppLayout({ title, subtitle, activeKey, onNavigate, children }: AppLayoutProps) {
  const { isReadOnly } = useAuth();
  const { t } = useI18n();
  const [unreadCount, setUnreadCount] = useState(0);
  const lastCountRef = useRef(0);
  const throttleBackoffUntilRef = useRef(0);
  const inFlightRef = useRef(false);
  const lastFetchAtRef = useRef(0);
  const pushEnabled = localStorage.getItem("notifications_push_enabled") === "true";

  useEffect(() => {
    let mounted = true;
    const POLL_INTERVAL_MS = 120000;
    const THROTTLE_BACKOFF_MS = 5 * 60 * 1000;

    const fetchUnread = async () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() < throttleBackoffUntilRef.current) return;
      if (inFlightRef.current) return;
      if (Date.now() - lastFetchAtRef.current < 15_000) return;
      inFlightRef.current = true;
      lastFetchAtRef.current = Date.now();
      try {
        const data = await listNotifications({ status: "active", unread: true });
        if (!mounted) return;
        const count = data?.results?.length || 0;
        setUnreadCount(count);
        if (pushEnabled && count > lastCountRef.current && Notification?.permission === "granted") {
          new Notification(t("notifications.push.title"), {
            body: t("notifications.push.body"),
          });
        }
        lastCountRef.current = count;
      } catch (err) {
        if (!mounted) return;
        const message = (err as Error)?.message || "";
        if (message.includes("429")) {
          throttleBackoffUntilRef.current = Date.now() + THROTTLE_BACKOFF_MS;
          return;
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    const onVisibilityOrFocus = () => {
      void fetchUnread();
    };

    fetchUnread();
    const id = window.setInterval(fetchUnread, POLL_INTERVAL_MS);
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    return () => {
      mounted = false;
      window.clearInterval(id);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [pushEnabled]);
  return (
    <div className="layout">
      <aside className="layout-sidebar">
        <div className="layout-brand">
          <img className="layout-brand-logo" src="/mars-logo.jpeg" alt="Mars logo" />
          <span className="layout-brand-text">{t("app.name")}</span>
        </div>
        <div className="layout-helper">{t("nav.helper")}</div>
        <nav className="layout-nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`layout-nav-item ${activeKey === item.key ? "active" : ""}`}
              onClick={() => onNavigate?.(item.key)}
            >
              <span className="layout-nav-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="layout-nav-label">{t(item.label)}</span>
              {item.key === "notifications" && unreadCount > 0 ? (
                <span className="layout-badge">{unreadCount}</span>
              ) : null}
            </button>
          ))}
        </nav>
      </aside>

      <main className="layout-main">
        <header className="layout-header">
          <div>
            <h1>{title}</h1>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {isReadOnly ? <div className="layout-readonly">{t("header.readonly")}</div> : null}
          <div className="layout-actions">
            <div id="layout-header-slot" className="layout-header-slot" />
            <button
              type="button"
              className="layout-notifications"
              onClick={() => onNavigate?.("notifications")}
            >
              <span
                className={`layout-notifications-icon ${unreadCount > 0 ? "layout-pulse" : ""}`}
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" role="presentation">
                  <path
                    d="M12 4.5c-3 0-5.5 2.5-5.5 5.5v2.7l-1.4 2.4c-.3.5.1 1.1.7 1.1h13.4c.6 0 1-.6.7-1.1l-1.4-2.4V10c0-3-2.5-5.5-5.5-5.5z"
                    fill="currentColor"
                    opacity="0.2"
                  />
                  <path
                    d="M9.5 18.5c.4 1.1 1.4 1.8 2.5 1.8s2.1-.7 2.5-1.8"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M6.5 12.7V10c0-3 2.5-5.5 5.5-5.5s5.5 2.5 5.5 5.5v2.7"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="layout-notifications-label">{t("nav.notifications")}</span>
              {unreadCount > 0 ? <span className="layout-badge">{unreadCount}</span> : null}
            </button>
          </div>
        </header>
        <section className="layout-content">{children}</section>
      </main>
    </div>
  );
}
