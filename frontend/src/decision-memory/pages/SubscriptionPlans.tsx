import React, { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { fetchTeamSettings, updateTeamSettings, type TeamSettings } from "../../api/teamSettings";
import {
  createSubscriptionCheckout,
  confirmSubscriptionCheckout,
} from "../api/endpoints";
import { useI18n } from "../i18n";
import { useAuth } from "../auth/useAuth";

type PlanId = "free" | "pro" | "premium";

const PLAN_ORDER: PlanId[] = ["free", "pro", "premium"];
const PLAN_LIMITS: Record<
  PlanId,
  { maxMembers: number; maxContexts: number; maxSimulations: number; pdf: boolean; share: boolean; governance: boolean }
> = {
  free: { maxMembers: 3, maxContexts: 10, maxSimulations: 10, pdf: false, share: false, governance: false },
  pro: { maxMembers: 10, maxContexts: 75, maxSimulations: 40, pdf: true, share: true, governance: true },
  premium: { maxMembers: 0, maxContexts: 0, maxSimulations: 0, pdf: true, share: true, governance: true },
};
const PLAN_PRICING: Record<PlanId, { price: number; oldPrice?: number }> = {
  free: { price: 0 },
  pro: { price: 20 },
  premium: { price: 30, oldPrice: 50 },
};

export function SubscriptionPlans() {
  const { t } = useI18n();
  const { isReadOnly } = useAuth();
  const teamId = localStorage.getItem("active_team_id");
  const [settings, setSettings] = useState<TeamSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPlan, setSavingPlan] = useState<PlanId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const limitLabel = (value: number) => (value <= 0 ? t("subscription.unlimited") : String(value));

  useEffect(() => {
    let mounted = true;
    if (!teamId) {
      setLoading(false);
      setError(t("subscription.error.team"));
      return () => {
        mounted = false;
      };
    }
    setLoading(true);
    fetchTeamSettings(teamId)
      .then((data) => {
        if (!mounted) return;
        if (!data) {
          setError(t("subscription.error.load"));
          return;
        }
        setSettings(data);
        setError(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [teamId, t]);

  const caps = settings?.plan_caps;
  const activePlan = settings?.plan ?? "free";
  const planRows = useMemo(
    () =>
      PLAN_ORDER.map((plan) => ({
        id: plan,
        title: t(`settings.plan.${plan}`),
        description: t(`settings.plan.${plan}.desc`),
        fit: t(`subscription.plan.${plan}.fit`),
        recommended: plan === "pro",
        limits: PLAN_LIMITS[plan],
        pricing: PLAN_PRICING[plan],
        points: [
          t(`subscription.plan.${plan}.point.1`),
          t(`subscription.plan.${plan}.point.2`),
          t(`subscription.plan.${plan}.point.3`),
        ],
      })),
    [t]
  );
  const roiRows = useMemo(
    () =>
      PLAN_ORDER.map((plan) => ({
        id: plan,
        title: t(`settings.plan.${plan}`),
        scenario: t(`subscription.roi.${plan}.scenario`),
        impact: t(`subscription.roi.${plan}.impact`),
        horizon: t(`subscription.roi.${plan}.horizon`),
      })),
    [t]
  );

  const changePlan = async (plan: PlanId) => {
    if (!teamId || !settings || isReadOnly || savingPlan) return;
    if (settings.plan === plan) return;
    setSavingPlan(plan);
    setError(null);
    setSuccess(null);
    const updated = await updateTeamSettings(teamId, { plan });
    if (!updated) {
      setError(t("subscription.error.save"));
      setSavingPlan(null);
      return;
    }
    setSettings(updated);
    setSuccess(t("subscription.saved"));
    setSavingPlan(null);
  };

  const startPaidCheckout = async (plan: "pro" | "premium") => {
    if (!teamId || isReadOnly || savingPlan) return;
    setSavingPlan(plan);
    setError(null);
    setSuccess(null);
    try {
      const checkout = await createSubscriptionCheckout(teamId, { plan });
      if (checkout.provider === "internal") {
        await confirmSubscriptionCheckout(teamId, { checkout_token: checkout.checkout_token });
        const refreshed = await fetchTeamSettings(teamId);
        if (refreshed) {
          setSettings(refreshed);
        }
        setSuccess(t("subscription.saved"));
      } else {
        setSuccess(t("subscription.payment.checkout_created"));
      }
    } catch (err) {
      setError((err as Error).message || t("subscription.error.save"));
    } finally {
      setSavingPlan(null);
    }
  };

  return (
    <section className="dm-section">
      <SectionHeader title={t("subscription.title")} subtitle={t("subscription.subtitle")} />

      {loading ? (
        <Card>
          <div className="dm-muted">{t("subscription.loading")}</div>
        </Card>
      ) : null}

      {!loading && error ? (
        <Card>
          <div className="dm-error">{error}</div>
        </Card>
      ) : null}

      {!loading && settings ? (
        <>
          <Card className="dm-subscription-hero">
            <div className="dm-subscription-hero-grid">
              <div>
                <div className="dm-subscription-hero-kicker">{t("subscription.hero.kicker")}</div>
                <div className="dm-subscription-hero-title">{t("subscription.hero.title")}</div>
                <div className="dm-subscription-hero-subtitle">{t("subscription.hero.subtitle")}</div>
              </div>
              <div className="dm-subscription-current">
                <span className="dm-muted">{t("subscription.current")}</span>
                <span className="dm-chip dm-chip-primary">{t(`settings.plan.${activePlan}`)}</span>
              </div>
            </div>
            <div className="dm-subscription-caps">
              <div className="dm-subscription-cap">
                <span>{t("subscription.feature.members")}</span>
                <strong>
                  {typeof caps?.max_members === "number" ? limitLabel(caps.max_members) : "-"}
                </strong>
              </div>
              <div className="dm-subscription-cap">
                <span>{t("subscription.feature.contexts")}</span>
                <strong>
                  {typeof caps?.max_contexts_per_month === "number"
                    ? limitLabel(caps.max_contexts_per_month)
                    : "-"}
                </strong>
              </div>
              <div className="dm-subscription-cap">
                <span>{t("subscription.feature.simulations")}</span>
                <strong>
                  {typeof caps?.max_simulations_per_month === "number"
                    ? limitLabel(caps.max_simulations_per_month)
                    : "-"}
                </strong>
              </div>
              <div className="dm-subscription-cap">
                <span>{t("subscription.feature.pdf")}</span>
                <strong>{caps?.pdf_reports ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</strong>
              </div>
              <div className="dm-subscription-cap">
                <span>{t("subscription.feature.share")}</span>
                <strong>{caps?.share_links ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</strong>
              </div>
            </div>
          </Card>
          {isReadOnly ? (
            <Card>
              <div className="dm-muted">{t("subscription.readonly")}</div>
            </Card>
          ) : null}
          {success ? (
            <Card>
              <div className="dm-success">{success}</div>
            </Card>
          ) : null}
          <Card className="dm-subscription-selector">
            <div className="dm-card-title">{t("subscription.selector.title")}</div>
            <div className="dm-muted dm-space-top-sm">{t("subscription.selector.subtitle")}</div>
            <div className="dm-billing-panel">
              <div className="dm-muted">{t("subscription.payment.admin_only")}</div>
            </div>
            <div className="dm-plan-grid">
              {planRows.map((plan) => {
                const isActive = activePlan === plan.id;
                const isBusy = savingPlan === plan.id;
                return (
                  <Card
                    key={plan.id}
                    className={`dm-plan-card dm-plan-tone-${plan.id} ${isActive ? "dm-plan-card-active" : ""}`}
                  >
                    <div className="dm-plan-head">
                      <div>
                        <div className="dm-card-title">{plan.title}</div>
                        <div className="dm-plan-price-row">
                          {typeof plan.pricing.oldPrice === "number" ? (
                            <span className="dm-plan-price-old">${plan.pricing.oldPrice}</span>
                          ) : null}
                          <span className="dm-plan-price-current">${plan.pricing.price}</span>
                          <span className="dm-plan-price-period">{t("subscription.price.month")}</span>
                          {typeof plan.pricing.oldPrice === "number" ? (
                            <span className="dm-chip dm-chip-discount">{t("subscription.price.discount")}</span>
                          ) : null}
                        </div>
                        <div className="dm-muted">{plan.description}</div>
                        <div className="dm-plan-fit">{plan.fit}</div>
                      </div>
                      <div className="dm-plan-tags">
                        {plan.recommended ? (
                          <span className="dm-chip dm-chip-premium">{t("subscription.recommended")}</span>
                        ) : null}
                        {isActive ? <span className="dm-chip dm-chip-ok">{t("subscription.current")}</span> : null}
                      </div>
                    </div>
                    <div className="dm-plan-feature-list">
                      {plan.points.map((point) => (
                        <div key={point} className="dm-plan-feature-item">
                          <span className="dm-plan-feature-dot" />
                          <span>{point}</span>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      className={isActive ? "dm-secondary-button" : "dm-primary-button"}
                      disabled={isReadOnly || isActive || isBusy || !!savingPlan}
                      data-loading={isBusy ? "true" : "false"}
                      onClick={() => {
                        if (plan.id === "free") {
                          changePlan("free");
                          return;
                        }
                        startPaidCheckout(plan.id);
                      }}
                    >
                      {isBusy
                        ? t("subscription.updating")
                        : isActive
                        ? t("subscription.current")
                        : plan.id === "free"
                        ? t("subscription.choose")
                        : t("subscription.payment.buy")}
                    </button>
                  </Card>
                );
              })}
            </div>
          </Card>
          <Card className="dm-subscription-compare">
            <div className="dm-card-title">{t("subscription.compare.title")}</div>
            <div className="dm-muted dm-space-top-sm">{t("subscription.compare.subtitle")}</div>
            <div className="dm-subscription-table-wrap">
              <table className="dm-subscription-table">
                <thead>
                  <tr>
                    <th>{t("subscription.compare.feature")}</th>
                    <th>{t("settings.plan.free")}</th>
                    <th>{t("settings.plan.pro")}</th>
                    <th>{t("settings.plan.premium")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{t("subscription.feature.members")}</td>
                    <td>{limitLabel(PLAN_LIMITS.free.maxMembers)}</td>
                    <td>{limitLabel(PLAN_LIMITS.pro.maxMembers)}</td>
                    <td>{limitLabel(PLAN_LIMITS.premium.maxMembers)}</td>
                  </tr>
                  <tr>
                    <td>{t("subscription.feature.contexts")}</td>
                    <td>{limitLabel(PLAN_LIMITS.free.maxContexts)}</td>
                    <td>{limitLabel(PLAN_LIMITS.pro.maxContexts)}</td>
                    <td>{limitLabel(PLAN_LIMITS.premium.maxContexts)}</td>
                  </tr>
                  <tr>
                    <td>{t("subscription.feature.simulations")}</td>
                    <td>{limitLabel(PLAN_LIMITS.free.maxSimulations)}</td>
                    <td>{limitLabel(PLAN_LIMITS.pro.maxSimulations)}</td>
                    <td>{limitLabel(PLAN_LIMITS.premium.maxSimulations)}</td>
                  </tr>
                  <tr>
                    <td>{t("subscription.feature.pdf")}</td>
                    <td>{PLAN_LIMITS.free.pdf ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                    <td>{PLAN_LIMITS.pro.pdf ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                    <td>{PLAN_LIMITS.premium.pdf ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                  </tr>
                  <tr>
                    <td>{t("subscription.feature.share")}</td>
                    <td>{PLAN_LIMITS.free.share ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                    <td>{PLAN_LIMITS.pro.share ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                    <td>{PLAN_LIMITS.premium.share ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                  </tr>
                  <tr>
                    <td>{t("settings.governance.mode")}</td>
                    <td>{PLAN_LIMITS.free.governance ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                    <td>{PLAN_LIMITS.pro.governance ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                    <td>{PLAN_LIMITS.premium.governance ? t("settings.toggle.enabled") : t("settings.toggle.disabled")}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
          <Card className="dm-subscription-roi">
            <div className="dm-card-title">{t("subscription.roi.title")}</div>
            <div className="dm-muted dm-space-top-sm">{t("subscription.roi.subtitle")}</div>
            <div className="dm-subscription-investor-summary">
              <div className="dm-subscription-investor-title">{t("subscription.investor.title")}</div>
              <div className="dm-subscription-investor-text">{t("subscription.investor.text")}</div>
              <div className="dm-subscription-investor-signals">
                <span className="dm-subscription-investor-signal">{t("subscription.investor.signal.1")}</span>
                <span className="dm-subscription-investor-signal">{t("subscription.investor.signal.2")}</span>
                <span className="dm-subscription-investor-signal">{t("subscription.investor.signal.3")}</span>
              </div>
            </div>
            <div className="dm-subscription-roi-grid">
              {roiRows.map((row) => (
                <div key={row.id} className={`dm-subscription-roi-card dm-plan-tone-${row.id}`}>
                  <div className="dm-subscription-roi-plan">{row.title}</div>
                  <div className="dm-subscription-roi-scenario">{row.scenario}</div>
                  <div className="dm-subscription-roi-meta">
                    <span>{t("subscription.roi.impact")}: {row.impact}</span>
                    <span>{t("subscription.roi.horizon")}: {row.horizon}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="dm-subscription-footer-note">
            <div className="dm-muted">{t("subscription.footer.note")}</div>
          </Card>
        </>
      ) : null}
    </section>
  );
}
