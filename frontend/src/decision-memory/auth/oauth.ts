type Provider = "github" | "google" | "apple";

const CLIENT_IDS: Record<Provider, string | undefined> = {
  github: import.meta.env.VITE_GITHUB_CLIENT_ID,
  google: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  apple: import.meta.env.VITE_APPLE_CLIENT_ID
};

export function getOAuthRedirectUri() {
  return `${window.location.origin}/decision-memory/auth/callback`;
}

export function startOAuth(provider: Provider) {
  const clientId = CLIENT_IDS[provider];
  if (!clientId) {
    throw new Error(`${provider} client id is not configured.`);
  }
  const redirectUri = getOAuthRedirectUri();
  const state = `${provider}:${Math.random().toString(36).slice(2)}`;
  sessionStorage.setItem("oauth_provider", provider);
  sessionStorage.setItem("oauth_state", state);

  let authUrl = "";
  if (provider === "github") {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "read:user user:email",
      state
    });
    authUrl = `https://github.com/login/oauth/authorize?${params.toString()}`;
  } else if (provider === "google") {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "offline",
      prompt: "consent",
      state
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "name email",
      response_mode: "query",
      state
    });
    authUrl = `https://appleid.apple.com/auth/authorize?${params.toString()}`;
  }

  window.location.href = authUrl;
}
