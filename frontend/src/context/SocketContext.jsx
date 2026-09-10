import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useAuth, getAuthToken } from "./AuthContext";

const SocketContext = createContext({
  socket: null,
  isConnected: false,
});

const BACKEND_SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

export const SocketProvider = ({ children }) => {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef(null);

  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocket(null);
        setIsConnected(false);
      }
      return;
    }

    const getToken = () => {
      const localToken = getAuthToken();
      if (localToken) return localToken;
      if (typeof document === "undefined") return null;
      const cookies = document.cookie.split(";");
      for (let cookie of cookies) {
        const [name, value] = cookie.trim().split("=");
        if (name === "token") return value;
      }
      return null;
    };

    const token = getToken();
    const newSocket = io(BACKEND_SOCKET_URL, {
      withCredentials: true,
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socketRef.current = newSocket;
    setSocket(newSocket);
    console.log(`[SOCKET] client URL = ${BACKEND_SOCKET_URL}`);

    newSocket.on("connect", () => {
      console.log(`[CLIENT-1] Socket connected: ${newSocket.id}`);
      console.log(`[CLIENT-2] Authenticated`);
      console.log(`[CLIENT-3] User ID: ${user.id || user._id}`);
      console.log(`[CLIENT-4] Joined/available notification socket`);
      console.log(`[SOCKET] connected = ${newSocket.connected}`);
      setIsConnected(true);
    });

    newSocket.on("disconnect", () => {
      setIsConnected(false);
    });

    newSocket.on("connect_error", (err) => {
      console.error(`[CLIENT] Socket connection error: ${err.message}`);
      setIsConnected(false);
    });

    return () => {
      newSocket.disconnect();
      socketRef.current = null;
      setSocket(null);
      setIsConnected(false);
    };
  }, [user?.id || user?._id]);

  return (
    <SocketContext.Provider value={{ socket, isConnected }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  return useContext(SocketContext);
};
