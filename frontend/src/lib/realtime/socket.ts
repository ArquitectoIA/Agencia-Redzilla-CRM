"use client";

import { io, type Socket } from "socket.io-client";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

let socket: Socket | null = null;
let key = "";

/** Conexión Socket.IO autenticada para la cuenta activa (una por pestaña). */
export function connectRealtime(token: string, accountId: string): Socket {
  const nextKey = `${accountId}`;
  if (socket && key === nextKey) {
    socket.auth = { token, accountId };
    return socket;
  }
  socket?.disconnect();
  key = nextKey;
  socket = io(SOCKET_URL, { path: "/socket.io", transports: ["websocket"], auth: { token, accountId } });
  return socket;
}

export function getSocket() {
  return socket;
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
  key = "";
}
