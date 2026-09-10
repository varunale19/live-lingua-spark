import React from "react";
import { hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";
import { getRouter } from "./router.js";
import { AuthProvider } from "./context/AuthContext";
import { SocketProvider } from "./context/SocketContext";

const router = getRouter();

hydrateRoot(
  document,
  React.createElement(
    AuthProvider,
    null,
    React.createElement(SocketProvider, null, React.createElement(StartClient, { router })),
  ),
);
