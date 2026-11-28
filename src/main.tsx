import "@fontsource-variable/inter";
import "@fontsource-variable/geist-mono";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { watchPalette } from "./palette";

watchPalette();
createRoot(document.getElementById("root")!).render(<App />);
