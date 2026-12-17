import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import "./storefront-extras.css";
import "./sf-full-match.css";
import "./sf-match-v2.css";
import "./sf-desktop.css";
import "./natsu-theme.css";
import "./natsu-home.css";
import "./natsu-shell.css";
import "./natsu-port.css";
import "./falling-petals.css";
import "./messenger-chat.css";
import "./yuki-ux-v2.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
