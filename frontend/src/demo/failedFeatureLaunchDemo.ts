export type DemoPattern = {
  pattern: string;
  category: string;
  risk_level: "HIGH" | "MEDIUM";
  trend: "WORSENING" | "IMPROVING" | "STABLE" | "INSUFFICIENT_DATA";
  recent_occurrences: number;
  trend_window_days: number;
};

export type DemoData = {
  context: { title: string; description: string };
  dqs: { level: "NEEDS_ATTENTION"; summary: string };
  trend: Array<{ level: "STRONG" | "MODERATE" | "NEEDS_ATTENTION" | "INSUFFICIENT_DATA" }>;
  risks: DemoPattern[];
  nextAction: { label: string; route: string };
};

const DEMO_DATA: Record<string, DemoData> = {
  en: {
    context: {
      title: "Failed Feature Launch — Onboarding Optimization",
      description:
        "Review of a rollout where onboarding changes reduced activation and increased drop-off."
    },
    dqs: {
      level: "NEEDS_ATTENTION",
      summary: "Recent decisions show low evaluation coverage and repeated low-outcome patterns."
    },
    trend: [
      { level: "MODERATE" },
      { level: "MODERATE" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" }
    ],
    risks: [
      {
        pattern: "Delayed onboarding verification",
        category: "RISKS",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 4,
        trend_window_days: 90
      },
      {
        pattern: "Unclear activation checklist",
        category: "CONTENT",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 3,
        trend_window_days: 90
      },
      {
        pattern: "Incomplete rollout monitoring",
        category: "TECH",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 2,
        trend_window_days: 90
      }
    ],
    nextAction: {
      label: "Review applied decisions",
      route: "/decision-memory/history?status=APPLIED"
    }
  },
  ru: {
    context: {
      title: "Неудачный запуск функции — оптимизация онбординга",
      description:
        "Разбор запуска, где изменения в онбординге снизили активацию и увеличили отток."
    },
    dqs: {
      level: "NEEDS_ATTENTION",
      summary: "Недавние решения имеют низкое покрытие оценкой и повторяют слабые паттерны."
    },
    trend: [
      { level: "MODERATE" },
      { level: "MODERATE" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" }
    ],
    risks: [
      {
        pattern: "Задержка верификации на онбординге",
        category: "Риски",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 4,
        trend_window_days: 90
      },
      {
        pattern: "Неясный чек‑лист активации",
        category: "Контент",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 3,
        trend_window_days: 90
      },
      {
        pattern: "Слабый мониторинг запуска",
        category: "Технологии",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 2,
        trend_window_days: 90
      }
    ],
    nextAction: {
      label: "Оценить применённые решения",
      route: "/decision-memory/history?status=APPLIED"
    }
  },
  pt: {
    context: {
      title: "Lançamento fracassado — otimização de onboarding",
      description:
        "Revisão de um rollout em que mudanças no onboarding reduziram a ativação e aumentaram a evasão."
    },
    dqs: {
      level: "NEEDS_ATTENTION",
      summary: "Decisões recentes têm baixa cobertura de avaliação e repetem padrões fracos."
    },
    trend: [
      { level: "MODERATE" },
      { level: "MODERATE" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" },
      { level: "NEEDS_ATTENTION" }
    ],
    risks: [
      {
        pattern: "Verificação de onboarding atrasada",
        category: "Riscos",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 4,
        trend_window_days: 90
      },
      {
        pattern: "Checklist de ativação pouco claro",
        category: "Conteúdo",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 3,
        trend_window_days: 90
      },
      {
        pattern: "Monitoramento incompleto do rollout",
        category: "Tecnologia",
        risk_level: "HIGH",
        trend: "WORSENING",
        recent_occurrences: 2,
        trend_window_days: 90
      }
    ],
    nextAction: {
      label: "Avaliar decisões aplicadas",
      route: "/decision-memory/history?status=APPLIED"
    }
  }
};

export function getFailedFeatureLaunchDemo(language: "en" | "ru" | "pt"): DemoData {
  return DEMO_DATA[language] ?? DEMO_DATA.en;
}
