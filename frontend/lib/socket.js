// lib/socket.js
// Singleton Socket.io client — safe to import from any component.

import { io } from "socket.io-client";

const SIGNAL_URL =
  process.env.NEXT_PUBLIC_SIGNAL_URL || "http://localhost:4000";

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(SIGNAL_URL, {
      transports: ["websocket"],
      autoConnect: false,
    });
  }
  return socket;
}

export function connectSocket() {
  const s = getSocket();
  if (!s.connected) s.connect();
  return s;
}
