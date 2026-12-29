import { StrictMode } from "react";
import { clearChunkReloadFlag, registerChunkErrorHandler } from "./utils/retryImport";
import { createRoot } from "react-dom/client";
import App from "./App";
import { bootMounted } from "./utils/bootHandshake";
import "./index.css";
import "./styles/admin-tokens.css";
import "./styles/checkout.css";
import "./styles/winter.css";
import "./ios.css";

registerChunkErrorHandler();
/* vite:preloadError handled once by registerChunkErrorHandler(); no raw reload loop */
window.addEventListener("load", clearChunkReloadFlag);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// React render оғоз шуд; омодагии backend-ро AppRuntime алоҳида тасдиқ мекунад.
bootMounted();
