import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
// Polices auto-hébergées (OFL, @fontsource) : Inter (repli après les polices système) et Roboto Mono.
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/roboto-mono/wght.css";
import "./styles/index.css";
import { listenForPushChime } from "./lib/chime";

const root = document.getElementById("root");
if (!root) throw new Error("Élément #root introuvable");

listenForPushChime();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
