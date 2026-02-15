import React from "react";
import { createRoot } from "react-dom/client";
import { DecisionMemoryRoot } from "./decision-memory/DecisionMemoryRoot";
import "./styles.css";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <React.StrictMode>
      <DecisionMemoryRoot />
    </React.StrictMode>
  );
}
