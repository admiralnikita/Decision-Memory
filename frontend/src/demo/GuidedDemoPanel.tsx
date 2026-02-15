import React, { useState } from "react";
import { DQSCard } from "../decision-memory/components/DQSCard";
import { TopRiskSignalsList } from "../decision-memory/components/TopRiskSignalsList";
import { NextActionCard } from "../decision-memory/components/NextActionCard";
import { getFailedFeatureLaunchDemo } from "./failedFeatureLaunchDemo";
import "../decision-memory.css";
import { useI18n } from "../decision-memory/i18n";

type GuidedDemoPanelProps = {
  onExit: () => void;
};

export function GuidedDemoPanel({ onExit }: GuidedDemoPanelProps) {
  const { t, language } = useI18n();
  const demo = getFailedFeatureLaunchDemo(language);
  const [step, setStep] = useState(0);

  return (
    <div className="dm-card dm-demo-panel">
      <div className="dm-card-title">{t("demo.title")}</div>
      <button type="button" className="dm-link dm-demo-exit" onClick={onExit}>
        {t("demo.exit")}
      </button>

      {step === 0 ? (
        <div>
          <div className="dm-demo-title">{demo.context.title}</div>
          <div className="dm-muted">{demo.context.description}</div>
        </div>
      ) : null}

      {step === 1 ? (
        <div>
          <div className="dm-demo-title">{t("demo.step2.title")}</div>
          <div className="dm-muted">{t("demo.step2.line1")}</div>
          <div className="dm-muted">{t("demo.step2.line2")}</div>
          <div className="dm-space-top">
            <TopRiskSignalsList
              patterns={demo.risks}
              limit={3}
            />
            <div className="dm-muted dm-space-top">
              {t("demo.placeholder")}
            </div>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div>
          <div className="dm-demo-title">{t("demo.step3.title")}</div>
          <div className="dm-muted">{t("demo.step3.line1")}</div>
          <div className="dm-muted">{t("demo.step3.line2")}</div>
          <div className="dm-space-top">
            <DQSCard dqs={demo.dqs as any} loading={false} error={null} />
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div>
          <div className="dm-demo-title">{t("demo.step4.title")}</div>
          <div className="dm-muted">{t("demo.step4.line1")}</div>
          <div className="dm-muted">{t("demo.step4.line2")}</div>
          <div className="dm-space-top">
            <NextActionCard
              contextCount={1}
              statusCounts={{ APPLIED: 3 }}
              onAction={() => {
                window.location.href = demo.nextAction.route;
              }}
            />
            <div className="dm-muted dm-space-top">
              {t("demo.placeholder")}
            </div>
          </div>
        </div>
      ) : null}

      <div className="dm-demo-controls">
        <button
          type="button"
          className="dm-primary-button"
          onClick={() => setStep((prev) => Math.min(prev + 1, 3))}
        >
          {step < 3 ? t("demo.next") : t("demo.finish")}
        </button>
      </div>
    </div>
  );
}
