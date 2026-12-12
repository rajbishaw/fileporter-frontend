import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { startEventRouter } from "./backend/events";
import "./index.css";

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
startEventRouter().then(
  () => root.render(<React.StrictMode><App /></React.StrictMode>),
  (error: unknown) => {
    console.error("Could not start backend event listeners.", error);
    root.render(<div role="alert">Could not connect to backend events. Restart FilePorter and check the logs.</div>);
  },
);
