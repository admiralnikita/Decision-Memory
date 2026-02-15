import React, { useEffect, useState } from "react";
import { createTeam, listTeams } from "../api/endpoints";
import "../../decision-memory.css";
import { translateBackendMessage, useI18n } from "../i18n";

type Team = {
  id: number | string;
  name: string;
};

type TeamSwitcherProps = {
  teams?: Team[];
  onTeamChange?: (teamId: string) => void;
};

export function TeamSwitcher({ teams: initialTeams, onTeamChange }: TeamSwitcherProps) {
  const { t } = useI18n();
  const [teams, setTeams] = useState<Team[]>(initialTeams ?? []);
  const [activeTeamId, setActiveTeamId] = useState<string>(() => {
    return localStorage.getItem("active_team_id") || "";
  });
  const [creating, setCreating] = useState(false);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialTeams && initialTeams.length) {
      setTeams(initialTeams);
      return;
    }
    listTeams()
      .then((data) => {
        setTeams(data || []);
        if (!activeTeamId && data?.[0]?.id) {
          setActiveTeamId(data[0].id.toString());
        }
      })
      .catch(() => {
        setTeams([]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTeams]);

  useEffect(() => {
    if (!activeTeamId) return;
    localStorage.setItem("active_team_id", activeTeamId);
    const selectedTeam = teams.find((team) => team.id.toString() === activeTeamId);
    if (selectedTeam?.name) {
      localStorage.setItem("active_team_name", selectedTeam.name);
    }
    onTeamChange?.(activeTeamId);
    window.dispatchEvent(new CustomEvent("team:changed"));
  }, [activeTeamId, onTeamChange, teams]);

  async function handleCreateTeam() {
    if (!newName.trim() || creatingTeam) return;
    setError(null);
    setCreatingTeam(true);
    try {
      const created = await createTeam({ name: newName.trim() });
      setTeams((prev) => [...prev, created]);
      setActiveTeamId(created.id.toString());
      setNewName("");
      setCreating(false);
    } catch (err) {
      const raw = (err as Error).message || t("team.error.create");
      setError(translateBackendMessage(raw, t));
    } finally {
      setCreatingTeam(false);
    }
  }

  const activeTeam = teams.find((team) => team.id.toString() === activeTeamId);

  return (
    <div className="dm-team-switcher">
      <div className="dm-team-label">{t("team.label")}</div>
      <div className="dm-team-control">
        <span className="dm-team-name">{activeTeam?.name ?? t("team.select")}</span>
        <select
          className="dm-team-select"
          value={activeTeamId}
          onChange={(event) => setActiveTeamId(event.target.value)}
        >
          {teams.map((team) => (
            <option key={team.id} value={team.id.toString()}>
              {team.name}
            </option>
          ))}
        </select>
      </div>
      <button
        className="dm-secondary-button dm-team-create"
        type="button"
        onClick={() => setCreating((value) => !value)}
      >
        {t("team.create")}
      </button>
      {creating ? (
        <div className="dm-team-form">
          <input
            className="dm-input"
            placeholder={t("team.name")}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
          />
          <button
            className="dm-primary-button"
            type="button"
            onClick={handleCreateTeam}
            disabled={creatingTeam || !newName.trim()}
            data-loading={creatingTeam ? "true" : "false"}
          >
            {creatingTeam ? t("settings.save.loading") : t("team.save")}
          </button>
        </div>
      ) : null}
      {error ? <div className="dm-error">{error}</div> : null}
    </div>
  );
}
