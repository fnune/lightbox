import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { Showcase } from "./showcase";
import "@fontsource-variable/inter";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
createRoot(root).render(
  <StrictMode>
    {new URLSearchParams(location.search).has("showcase") ? (
      <Showcase />
    ) : (
      <App />
    )}
  </StrictMode>,
);
