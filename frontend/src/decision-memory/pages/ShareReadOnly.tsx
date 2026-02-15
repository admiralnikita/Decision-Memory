import React, { useEffect, useMemo, useState } from "react";
import "../../decision-memory.css";
import { DQSCard } from "../components/DQSCard";
import { DQSTrend } from "../components/DQSTrend";
import { TopRiskSignalsList } from "../components/TopRiskSignalsList";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { useI18n } from "../i18n";

type SharePayload = {
  team_id: number;
  dqs: any;
  trend: any[];
  top_risks: any[];
};

export function ShareReadOnly() {
  const { t } = useI18n();
  const token = useMemo(() => {
    const parts = window.location.pathname.split("/share/ro/");
    return parts.length > 1 ? parts[1].replace(/\/$/, "") : "";
  }, []);

  const [data, setData] = useState<SharePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const baseUrl =
      (import.meta as { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL ||
      "http://127.0.0.1:8000";
    if (!token) {
      setLoading(false);
      setError("INVALID");
      return () => {
        mounted = false;
      };
    }
    fetch(`${baseUrl}/api/share/ro/${token}/`)
      .then(async (response) => {
        if (!response.ok) {
          let message = "";
          try {
            const data = await response.json();
            message = data?.error || "";
          } catch (err) {
            message = await response.text();
          }
          if (message.toLowerCase().includes("expired")) {
            throw new Error("EXPIRED");
          }
          if (message.toLowerCase().includes("invalid")) {
            throw new Error("INVALID");
          }
          throw new Error(message || t("share.unavailable"));
        }
        return response.json();
      })
      .then((payload) => {
        if (!mounted) return;
        setData(payload);
        setError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        setError((err as Error).message || t("share.unavailable"));
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [token]);

  if (loading) {
    return (
      <section className="dm-section">
        <Card>
          <div className="dm-muted">{t("share.loading")}</div>
        </Card>
      </section>
    );
  }

  if (error || !data) {
    const friendlyError = error === "EXPIRED"
      ? t("share.expired")
      : error === "INVALID"
      ? t("share.invalid")
      : error || t("share.unavailable");
    return (
      <section className="dm-section">
        <Card>
          <div className="dm-error">{friendlyError}</div>
        </Card>
      </section>
    );
  }

  return (
    <section className="dm-section dm-readonly-overview">
      <SectionHeader
        title={t("share.title")}
        subtitle={t("share.subtitle")}
      />
      <div className="dm-badge dm-badge-unknown dm-space-top">
        {t("share.badge")}
      </div>
      <DQSCard dqs={data.dqs} loading={false} error={null} />
      <div className="dm-space-top">
        <DQSTrend items={data.trend} loading={false} showRangeControls={false} />
      </div>
      <div className="dm-space-top">
        <SectionHeader
          title={t("toprisk.title")}
          subtitle={t("toprisk.subtext")}
        />
        <TopRiskSignalsList patterns={data.top_risks} limit={3} />
      </div>
    </section>
  );
}
