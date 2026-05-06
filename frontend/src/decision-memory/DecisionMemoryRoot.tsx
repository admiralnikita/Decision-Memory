import React, { useEffect, useState } from "react";
import { AuthProvider } from "./auth/AuthProvider";
import { LoginPage } from "./auth/LoginPage";
import { RegisterPage } from "./auth/RegisterPage";
import { AuthCallbackPage } from "./auth/AuthCallbackPage";
import { DecisionContext, DecisionContextHeader } from "./pages/DecisionContext";
import { DecisionContextCreate } from "./pages/DecisionContextCreate";
import { DecisionContextEdit } from "./pages/DecisionContextEdit";
import { DecisionContexts } from "./pages/DecisionContexts";
import { DecisionHistory } from "./pages/DecisionHistory";
import { DecisionHistoryDetail } from "./pages/DecisionHistoryDetail";
import { ReviewInbox } from "./pages/ReviewInbox";
import { DecisionPatterns } from "./pages/DecisionPatterns";
import { Dashboard } from "./pages/Dashboard";
import { AppLayout } from "../components/AppLayout";
import { Settings } from "./pages/Settings";
import { SubscriptionPlans } from "./pages/SubscriptionPlans";
import { ShareReadOnly } from "./pages/ShareReadOnly";
import { TeamPage } from "./pages/TeamPage";
import { Notifications } from "./pages/Notifications";
import { LanguageProvider, useI18n } from "./i18n";
import { ThemeProvider } from "./theme";
import { getCurrentPath, navigate as appNavigate } from "./router";

function usePathname() {
  const [pathname, setPathname] = useState(window.location.pathname);
  useEffect(() => {
    const handler = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);
  return pathname;
}

function DecisionMemoryRootInner() {
  const pathname = usePathname();
  const { t } = useI18n();
  const [contextLayout, setContextLayout] = useState<{ title: string; subtitle: string }>({
    title: t("context.title"),
    subtitle: t("context.layout.subtitle"),
  });

  let content: React.ReactNode = null;
  let layoutTitle = "";
  let layoutSubtitle = "";
  let activeKey = "dashboard";
  const navigate = (key: string) => {
    if (key === "dashboard") {
      navigateTo("/decision-memory");
    } else if (key === "review") {
      navigateTo("/decision-memory/review");
    } else if (key === "contexts") {
      navigateTo("/decision-memory/contexts");
    } else if (key === "history") {
      navigateTo("/decision-memory/history");
    } else if (key === "notifications") {
      navigateTo("/decision-memory/notifications");
    } else if (key === "patterns") {
      navigateTo("/decision-memory/patterns");
    } else if (key === "team") {
      navigateTo("/decision-memory/team");
    } else if (key === "settings") {
      navigateTo("/decision-memory/settings");
    }
  };
  function navigateTo(to: string) {
    appNavigate(to);
  }
  const wrapLayout = (node: React.ReactNode) => (
    <AppLayout title={layoutTitle} subtitle={layoutSubtitle} activeKey={activeKey} onNavigate={navigate}>
      {node}
    </AppLayout>
  );
  if (pathname.startsWith("/share/ro/")) {
    content = <ShareReadOnly />;
  } else if (pathname === "/" || pathname === "/decision-memory/login") {
    content = <LoginPage />;
  } else if (pathname === "/decision-memory/auth/callback") {
    content = <AuthCallbackPage />;
  } else if (pathname === "/decision-memory/register") {
    content = <RegisterPage />;
  } else if (pathname === "/decision-memory/contexts") {
    activeKey = "contexts";
    layoutTitle = t("nav.contexts");
    layoutSubtitle = t("contexts.layout.subtitle");
    content = wrapLayout(<DecisionContexts />);
  } else if (pathname === "/decision-memory/review") {
    activeKey = "review";
    layoutTitle = t("review.title");
    layoutSubtitle = t("review.layout.subtitle");
    content = wrapLayout(<ReviewInbox />);
  } else if (pathname === "/decision-memory/context/new") {
    activeKey = "contexts";
    layoutTitle = t("context.create.title");
    layoutSubtitle = t("context.create.subtitle");
    content = wrapLayout(<DecisionContextCreate />);
  } else if (/^\/decision-memory\/context\/\d+\/edit$/.test(pathname)) {
    activeKey = "contexts";
    layoutTitle = "Edit decision context";
    layoutSubtitle = "Update context details and status.";
    content = wrapLayout(<DecisionContextEdit />);
  } else if (pathname.startsWith("/decision-memory/context/")) {
    activeKey = "contexts";
    layoutTitle = contextLayout.title;
    layoutSubtitle = contextLayout.subtitle;
    content = wrapLayout(
      <>
        <DecisionContextHeader
          onLoaded={(title, description) => {
            setContextLayout({
              title,
              subtitle: description || t("context.layout.subtitle"),
            });
          }}
        />
        <DecisionContext />
      </>
    );
  } else if (pathname === "/decision-memory/history") {
    activeKey = "history";
    layoutTitle = t("nav.history");
    layoutSubtitle = t("history.layout.subtitle");
    content = wrapLayout(<DecisionHistory />);
  } else if (pathname.startsWith("/decision-memory/history/")) {
    activeKey = "history";
    layoutTitle = t("history.detail.title");
    layoutSubtitle = t("history.detail.subtitle");
    content = wrapLayout(<DecisionHistoryDetail />);
  } else if (pathname === "/decision-memory/notifications") {
    activeKey = "notifications";
    layoutTitle = t("nav.notifications");
    layoutSubtitle = t("notifications.layout.subtitle");
    content = wrapLayout(<Notifications />);
  } else if (pathname === "/decision-memory/patterns") {
    activeKey = "patterns";
    layoutTitle = t("nav.patterns");
    layoutSubtitle = t("patterns.layout.subtitle");
    content = wrapLayout(<DecisionPatterns />);
  } else if (pathname === "/decision-memory/team") {
    activeKey = "team";
    layoutTitle = t("team.page.title");
    layoutSubtitle = t("team.page.subtitle");
    content = wrapLayout(<TeamPage />);
  } else if (pathname === "/decision-memory" || pathname === "/decision-memory/") {
    activeKey = "dashboard";
    layoutTitle = t("dashboard.title");
    layoutSubtitle = t("dashboard.subtitle");
    content = wrapLayout(<Dashboard />);
  } else if (pathname === "/decision-memory/settings") {
    activeKey = "settings";
    layoutTitle = t("nav.settings");
    layoutSubtitle = t("settings.layout.subtitle");
    content = wrapLayout(<Settings />);
  } else if (pathname === "/decision-memory/settings/subscription") {
    activeKey = "settings";
    layoutTitle = t("subscription.title");
    layoutSubtitle = t("subscription.layout.subtitle");
    content = wrapLayout(<SubscriptionPlans />);
  } else {
    activeKey = "dashboard";
    layoutTitle = t("app.name");
    layoutSubtitle = getCurrentPath();
    content = wrapLayout(
      <section className="dm-section">
        <h2>Page not found</h2>
      </section>
    );
  }

  return <AuthProvider>{content}</AuthProvider>;
}

export function DecisionMemoryRoot() {
  return (
    <LanguageProvider>
      <ThemeProvider>
        <DecisionMemoryRootInner />
      </ThemeProvider>
    </LanguageProvider>
  );
}
