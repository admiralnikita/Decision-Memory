const ACCESS_TOKEN_KEY = "access_token";
const REFRESH_TOKEN_KEY = "refresh_token";
const TEAM_ID_KEY = "active_team_id";
const TEAM_NAME_KEY = "active_team_name";
const TEAM_ROLE_KEY = "team_role";
const USER_ROLE_KEY = "user_role";

export type AuthTokens = {
  access?: string;
  refresh?: string;
  key?: string;
};

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function getActiveTeamId() {
  return localStorage.getItem(TEAM_ID_KEY);
}

export function storeAuthTokens(tokens: AuthTokens) {
  const access = tokens.access ?? tokens.key;
  if (access) {
    localStorage.setItem(ACCESS_TOKEN_KEY, access);
  }
  if (tokens.refresh) {
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh);
  }
}

export function clearSessionStorage() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(TEAM_ID_KEY);
  localStorage.removeItem(TEAM_NAME_KEY);
  localStorage.removeItem(TEAM_ROLE_KEY);
  localStorage.removeItem(USER_ROLE_KEY);
}
