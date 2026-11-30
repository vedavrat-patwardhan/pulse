"use client";

import { createContext, useContext, useEffect } from "react";
import { getEngine } from "./client";

const SessionUserContext = createContext<string | null>(null);

/** The server-verified user of this page. Offline ops are stamped from it, never from stored IndexedDB meta. */
export const useSessionUserId = () => useContext(SessionUserContext);

export function SessionUserProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  useEffect(() => {
    void getEngine().setSessionUser(userId);
  }, [userId]);
  return <SessionUserContext.Provider value={userId}>{children}</SessionUserContext.Provider>;
}
