import React, { useEffect, useState } from "react";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { listNotifications, respondNotification, markAllNotificationsRead } from "../api/endpoints";
import type { NotificationItem } from "../api/types";
import { translateBackendMessage, useI18n } from "../i18n";

export function Notifications() {
  const { t } = useI18n();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "invites" | "unread" | "history">("all");
  const [dismissingIds, setDismissingIds] = useState<number[]>([]);
  const [pushEnabled, setPushEnabled] = useState(
    localStorage.getItem("notifications_push_enabled") === "true"
  );

  const refresh = (nextFilter = filter) => {
    setLoading(true);
    setError(null);
    const status = nextFilter === "history" ? "resolved" : "active";
    const unread = nextFilter === "unread";
    listNotifications({ status, unread })
      .then((data) => setItems(data?.results || []))
      .catch((err) => {
        setError(translateBackendMessage(err?.message || t("notifications.error"), t));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    refresh(filter);
  }, [filter]);

  const handleAction = async (id: number, action: "accept" | "decline" | "read") => {
    setActionLoading(id);
    try {
      await respondNotification(id, action);
      if (action === "read") {
        setDismissingIds((prev) => [...prev, id]);
        window.setTimeout(() => {
          setItems((prev) => prev.filter((item) => item.id !== id));
          setDismissingIds((prev) => prev.filter((itemId) => itemId !== id));
          if (filter === "unread") {
            refresh(filter);
          }
        }, 240);
      } else {
        refresh();
      }
    } catch (err) {
      setError(translateBackendMessage((err as Error).message, t));
    } finally {
      setActionLoading(null);
    }
  };

  const handleMarkAllRead = async () => {
    setBulkLoading(true);
    try {
      await markAllNotificationsRead();
      setDismissingIds(items.map((item) => item.id));
      window.setTimeout(() => {
        setItems([]);
        setDismissingIds([]);
        if (filter === "unread") {
          refresh(filter);
        }
      }, 260);
    } catch (err) {
      setError(translateBackendMessage((err as Error).message, t));
    } finally {
      setBulkLoading(false);
    }
  };

  const invitesCount = items.filter((item) => item.kind === "INVITE").length;
  const unreadCount = items.filter((item) => !item.is_read).length;
  const visibleItems = filter === "invites" ? items.filter((item) => item.kind === "INVITE") : items;

  return (
    <section className="dm-section">
      <SectionHeader title={t("notifications.title")} subtitle={t("notifications.subtitle")} />
      <div className="dm-notify-hero">
        <div className="dm-notify-hero-main">
          <div className="dm-notify-hero-title">{t("notifications.hero.title")}</div>
          <div className="dm-notify-hero-subtitle">{t("notifications.hero.subtitle")}</div>
        </div>
        <div className="dm-notify-hero-stats">
          <div className="dm-notify-stat">
            <span>{t("notifications.count.all")}</span>
            <strong>{items.length}</strong>
          </div>
          <div className="dm-notify-stat">
            <span>{t("notifications.count.invites")}</span>
            <strong>{invitesCount}</strong>
          </div>
          <div className="dm-notify-stat">
            <span>{t("notifications.filter.unread")}</span>
            <strong>{unreadCount}</strong>
          </div>
          <div className="dm-notify-hero-pill">{t("notifications.hero.pill")}</div>
        </div>
      </div>
      <Card className="dm-space-top dm-notifications-card">
        <div className="dm-notify-top">
          <div className="dm-notify-counts dm-notify-counts-compact">
            <span className="dm-summary-chip">{t("notifications.count.all")}: {items.length}</span>
            <span className="dm-summary-chip">{t("notifications.count.invites")}: {invitesCount}</span>
            <span className="dm-summary-chip">{t("notifications.filter.unread")}: {unreadCount}</span>
          </div>
          <div className="dm-notify-filters-wrap">
            <div className="dm-notify-filters">
            <button
              type="button"
              className={`dm-filter-chip ${filter === "all" ? "active" : ""}`}
              onClick={() => setFilter("all")}
            >
              {t("notifications.filter.all")}
            </button>
            <button
              type="button"
              className={`dm-filter-chip ${filter === "invites" ? "active" : ""}`}
              onClick={() => setFilter("invites")}
            >
              {t("notifications.filter.invites")}
            </button>
            <button
              type="button"
              className={`dm-filter-chip ${filter === "unread" ? "active" : ""}`}
              onClick={() => setFilter("unread")}
            >
              {t("notifications.filter.unread")}
            </button>
            <button
              type="button"
              className={`dm-filter-chip ${filter === "history" ? "active" : ""}`}
              onClick={() => setFilter("history")}
            >
              {t("notifications.filter.history")}
            </button>
            </div>
            <button
              type="button"
              className="dm-filter-chip dm-filter-chip-action"
              onClick={handleMarkAllRead}
              disabled={bulkLoading || items.length === 0}
            >
              {bulkLoading ? t("notifications.mark_all_loading") : t("notifications.mark_all")}
            </button>
          </div>
        </div>

        <div className="dm-notify-push">
          <span className="dm-muted">{t("notifications.push.helper")}</span>
          <button
            type="button"
            className="dm-secondary-button"
            onClick={async () => {
              if (!("Notification" in window)) return;
              const permission = await Notification.requestPermission();
              const enabled = permission === "granted";
              localStorage.setItem("notifications_push_enabled", enabled ? "true" : "false");
              setPushEnabled(enabled);
            }}
          >
            {pushEnabled ? t("notifications.push.enabled") : t("notifications.push.enable")}
          </button>
        </div>

        {loading ? <div className="dm-muted">{t("common.loading")}</div> : null}
        {error ? <div className="dm-error">{error}</div> : null}
        {!loading && !error && visibleItems.length === 0 ? (
          <div className="dm-empty">
            <div className="dm-card-title">{t("notifications.empty.title")}</div>
            <div className="dm-muted">{t("notifications.empty.desc")}</div>
          </div>
        ) : null}

        {!loading && !error && visibleItems.length > 0 ? (
          <div className="dm-notify-list">
            {visibleItems.map((item) => {
              const date = item.created_at ? new Date(item.created_at).toLocaleString() : "—";
              const isInvite = item.kind === "INVITE";
              const kindLabel = isInvite ? t("notifications.kind.invite") : t("notifications.kind.notification");
              return (
                <div
                  key={item.id}
                  className={`dm-notify-item ${dismissingIds.includes(item.id) ? "dm-notify-dismiss" : ""}`}
                >
                  <div className="dm-notify-item-main">
                    <div className="dm-notify-item-head">
                      <span className={`dm-notify-kind ${isInvite ? "dm-notify-kind-invite" : ""}`}>
                        {kindLabel}
                      </span>
                      {!item.is_read ? <span className="dm-notify-unread-dot">{t("notifications.unread")}</span> : null}
                    </div>
                    <div className="dm-notify-item-title-row">
                      <span className="dm-notify-item-icon" aria-hidden="true">
                        {isInvite ? (
                          <svg viewBox="0 0 24 24" fill="none">
                            <path d="M4 7.5a2.5 2.5 0 0 1 2.5-2.5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9Z" stroke="currentColor" strokeWidth="1.5"/>
                            <path d="m6 8 6 4 6-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                          </svg>
                        ) : (
                          <svg viewBox="0 0 24 24" fill="none">
                            <path d="M7 10.5a5 5 0 0 1 10 0V14l1.5 2v1h-13v-1L7 14v-3.5Z" stroke="currentColor" strokeWidth="1.5"/>
                            <path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                          </svg>
                        )}
                      </span>
                      <div className="dm-notify-item-title">{item.title}</div>
                    </div>
                    <div className="dm-notify-item-message">{item.message}</div>
                    <div className="dm-notify-item-meta">{date}</div>
                  </div>
                  <div className="dm-notify-item-actions">
                    {isInvite ? (
                      <>
                        <button
                          type="button"
                          className="dm-action-button"
                          onClick={() => handleAction(item.id, "accept")}
                          disabled={actionLoading === item.id}
                        >
                          {t("notifications.accept")}
                        </button>
                        <button
                          type="button"
                          className="dm-action-button dm-action-muted"
                          onClick={() => handleAction(item.id, "decline")}
                          disabled={actionLoading === item.id}
                        >
                          {t("notifications.decline")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="dm-action-button dm-action-muted"
                          onClick={() => handleAction(item.id, "read")}
                          disabled={actionLoading === item.id || item.is_read}
                        >
                          {item.is_read ? t("notifications.read") : t("notifications.mark_read")}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </Card>
    </section>
  );
}
