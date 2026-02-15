import React, { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { TeamSwitcher } from "../components/TeamSwitcher";
import { useI18n } from "../i18n";
import { inviteTeamMember, listTeamMembers, listTeams, fetchDecisionSlaSummary } from "../api/endpoints";

type Team = {
  id: number | string;
  name: string;
};

export function TeamPage() {
  const { t } = useI18n();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteStatus, setInviteStatus] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [members, setMembers] = useState<{ user_id: number; email: string; status: string; last_seen: string | null }[]>([]);
  const [slaSummary, setSlaSummary] = useState<any>(null);
  const activeTeamId = localStorage.getItem("active_team_id") || "";
  const activeTeamName = localStorage.getItem("active_team_name") || t("team.select");

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    listTeams()
      .then((data) => {
        if (!mounted) return;
        setTeams(data || []);
        setError(null);
      })
      .catch(() => {
        if (!mounted) return;
        setError(t("team.error.load"));
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [t]);

  useEffect(() => {
    if (!activeTeamId) return;
    listTeamMembers(activeTeamId)
      .then((data) => setMembers(data?.results || []))
      .catch(() => {
        setMembers([]);
      });
    fetchDecisionSlaSummary(activeTeamId)
      .then((data) => setSlaSummary(data))
      .catch(() => setSlaSummary(null));
  }, [activeTeamId]);

  const summary = useMemo(
    () => ({
      total: teams.length,
      active: activeTeamName,
    }),
    [teams.length, activeTeamName]
  );

  return (
    <section className="dm-section">
      <SectionHeader title={t("team.page.title")} subtitle={t("team.page.subtitle")} />
      <div className="dm-team-hero">
        <div>
          <div className="dm-team-hero-title">{t("team.page.hero.title")}</div>
          <div className="dm-team-hero-subtitle">{t("team.page.hero.subtitle")}</div>
        </div>
        <div className="dm-team-hero-pill">{t("team.page.hero.pill")}</div>
      </div>
      <div className="dm-team-intro">{t("team.page.intro")}</div>
      <div className="dm-team-grid">
        <Card className="dm-team-card">
          <div className="dm-card-title dm-team-card-title">
            <span className="dm-team-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" role="presentation">
                <path
                  d="M5 10.5c0-2.2 1.8-4 4-4h6c2.2 0 4 1.8 4 4v3c0 2.2-1.8 4-4 4H9c-2.2 0-4-1.8-4-4v-3z"
                  fill="currentColor"
                  opacity="0.2"
                />
                <path
                  d="M8 9.5h8M8 13h6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            {t("team.page.summary.title")}
          </div>
          <div className="dm-team-summary">
            <div className="dm-team-summary-item">
              <div className="dm-muted">{t("team.page.summary.active")}</div>
              <div className="dm-team-summary-value">{summary.active}</div>
            </div>
            <div className="dm-team-summary-item">
              <div className="dm-muted">{t("team.page.summary.count")}</div>
              <div className="dm-team-summary-value">{summary.total}</div>
            </div>
          </div>
        </Card>
        <Card className="dm-team-card">
          <div className="dm-card-title dm-team-card-title">
            <span className="dm-team-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" role="presentation">
                <path
                  d="M7 6.5h10M7 12h10M7 17.5h10"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <circle cx="7" cy="6.5" r="1.5" fill="currentColor" opacity="0.4" />
                <circle cx="17" cy="12" r="1.5" fill="currentColor" opacity="0.4" />
                <circle cx="11" cy="17.5" r="1.5" fill="currentColor" opacity="0.4" />
              </svg>
            </span>
            {t("team.page.switcher.title")}
          </div>
          <div className="dm-muted">{t("team.page.switcher.subtitle")}</div>
          <div className="dm-space-top">
            <TeamSwitcher />
          </div>
        </Card>
        <Card className="dm-team-card dm-team-invite-card">
          <div className="dm-card-title dm-team-card-title">
            <span className="dm-team-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" role="presentation">
                <path
                  d="M8 11.5a3.5 3.5 0 1 1 7 0M5 18c0-2.2 1.8-4 4-4h6c2.2 0 4 1.8 4 4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="7" r="2.5" fill="currentColor" opacity="0.2" />
              </svg>
            </span>
            {t("team.page.invite.title")}
          </div>
          <div className="dm-muted">{t("team.page.invite.subtitle")}</div>
          <div className="dm-space-top dm-team-invite-form">
            <input
              className="dm-input"
              type="email"
              placeholder={t("team.page.invite.placeholder")}
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
            />
            <button
              type="button"
              className="dm-cta-button"
              disabled={!inviteEmail || !activeTeamId || inviteLoading}
              onClick={async () => {
                if (!inviteEmail || !activeTeamId) return;
                setInviteLoading(true);
                setInviteStatus(null);
                try {
                  await inviteTeamMember(activeTeamId, inviteEmail);
                  setInviteStatus(t("team.page.invite.sent"));
                  setInviteEmail("");
                } catch (err) {
                  setInviteStatus(t("team.page.invite.error"));
                } finally {
                  setInviteLoading(false);
                }
              }}
            >
              {inviteLoading ? t("team.page.invite.sending") : t("team.page.invite.action")}
            </button>
          </div>
          {inviteStatus ? <div className="dm-muted dm-space-top">{inviteStatus}</div> : null}
        </Card>
        <Card className="dm-team-card">
          <div className="dm-card-title dm-team-card-title">{t("team.sla.title")}</div>
          <div className="dm-muted">{t("team.sla.subtitle")}</div>
          <div className="dm-space-top dm-team-sla">
            <div className="dm-summary-chip dm-sla-chip dm-sla-overdue">
              {t("dashboard.sla.overdue").replace("{count}", String(slaSummary?.counts?.overdue ?? 0))}
            </div>
            <div className="dm-summary-chip dm-sla-chip dm-sla-due_soon">
              {t("dashboard.sla.due_soon").replace("{count}", String(slaSummary?.counts?.due_soon ?? 0))}
            </div>
            <div className="dm-summary-chip dm-sla-chip dm-sla-on_track">
              {t("dashboard.sla.on_track").replace("{count}", String(slaSummary?.counts?.on_track ?? 0))}
            </div>
          </div>
          <div className="dm-space-top">
            {(slaSummary?.workload ? Object.entries(slaSummary.workload) : []).map(([ownerId, workload]: any) => {
              const member = members.find((m) => String(m.user_id) === String(ownerId));
              return (
                <div key={ownerId} className="dm-team-sla-row">
                  <div>{member?.email || t("team.sla.owner_unknown")}</div>
                  <div className="dm-muted">{t("team.sla.owner_total").replace("{count}", String(workload.total))}</div>
                  <div className="dm-muted">{t("team.sla.owner_overdue").replace("{count}", String(workload.overdue))}</div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
      <Card className="dm-space-top dm-team-card">
        <div className="dm-card-title dm-team-card-title">
          <span className="dm-team-card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" role="presentation">
              <path
                d="M7 8.5a3 3 0 1 1 6 0M3.5 18c0-2.1 1.7-3.8 3.8-3.8h3.4c2.1 0 3.8 1.7 3.8 3.8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <path
                d="M15.5 8.5a2.5 2.5 0 1 1 5 0M14.5 18c0-1.8 1.4-3.2 3.2-3.2h1.8"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          </span>
          {t("team.page.members.title")}
        </div>
        <div className="dm-muted">{t("team.page.members.subtitle")}</div>
        <div className="dm-table dm-space-top dm-team-table">
          <div className="dm-table-header">
            {[t("team.page.members.email"), t("team.page.members.status"), t("team.page.members.last")].map((col) => (
              <div key={col} className="dm-table-cell dm-table-head">
                {col}
              </div>
            ))}
          </div>
          {members.length === 0 ? (
            <div className="dm-table-empty">{t("team.page.members.empty")}</div>
          ) : (
            members.map((member) => {
              const lastSeen = member.last_seen
                ? new Date(member.last_seen).toLocaleString()
                : t("common.na");
              const online = member.status === "online";
              return (
                <div key={member.email} className="dm-table-row">
                  <div className="dm-table-cell">{member.email}</div>
                  <div className="dm-table-cell">
                    <span className={`dm-status ${online ? "dm-status-online" : "dm-status-offline"}`}>
                      {online ? t("team.page.members.online") : t("team.page.members.offline")}
                    </span>
                  </div>
                  <div className="dm-table-cell">{lastSeen}</div>
                </div>
              );
            })
          )}
        </div>
      </Card>
      <Card className="dm-space-top">
        <div className="dm-card-title">{t("team.page.list.title")}</div>
        <div className="dm-muted">{t("team.page.list.subtitle")}</div>
        {loading ? <div className="dm-muted dm-space-top">{t("common.loading")}</div> : null}
        {error ? <div className="dm-error dm-space-top">{error}</div> : null}
        {!loading && !error && teams.length ? (
          <div className="dm-table dm-space-top dm-team-table">
            <div className="dm-table-summary">
              <div className="dm-summary-chip">{t("team.page.summary.count")}: {summary.total}</div>
              <div className="dm-summary-chip">{t("team.page.summary.active")}: {summary.active}</div>
            </div>
            <div className="dm-table-header">
              {[t("team.page.list.name"), t("team.page.list.active")].map((col) => (
                <div key={col} className="dm-table-cell dm-table-head">
                  {col}
                </div>
              ))}
            </div>
            {teams.map((team) => (
              <div key={team.id} className="dm-table-row">
                <div className="dm-table-cell">{team.name}</div>
                <div className="dm-table-cell">
                  {team.id.toString() === activeTeamId ? (
                    <span className="dm-badge dm-badge-ok">{t("team.page.list.active.badge")}</span>
                  ) : (
                    <span className="dm-badge dm-badge-neutral">{t("team.page.list.inactive.badge")}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </section>
  );
}
