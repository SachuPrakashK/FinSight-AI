import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "./api";
import i18n from "../../i18n";

export interface AuthUser {
  hasPassword: boolean;
  id: string;
  name: string;
  email: string;
  preferredLanguage: string;
  preferredCurrency: string;
  emailVerifiedAt: string | null;
  twoFactorEnabled: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  refresh: () => Promise<void>;
  logout: (all?: boolean) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => request<{ user: AuthUser }>("/auth/me"),
    retry: false,
    staleTime: 60_000,
  });
  const user = session.isError ? null : (session.data?.user ?? null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!session.isLoading) setReady(true);
  }, [session.isLoading]);
  useEffect(() => {
    if (user?.preferredLanguage) void i18n.changeLanguage(user.preferredLanguage);
  }, [user?.preferredLanguage]);
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      refresh: async () => {
        await queryClient.cancelQueries({ queryKey: ["auth", "me"] });
        const data = await request<{ user: AuthUser }>("/auth/me");
        queryClient.setQueryData(["auth", "me"], data);
      },
      logout: async (all = false) => {
        await request(all ? "/auth/logout-all" : "/auth/logout", {});
        await queryClient.cancelQueries({ queryKey: ["auth", "me"] });
        queryClient.removeQueries({ queryKey: ["dashboard"] });
        queryClient.removeQueries({ queryKey: ["ledger"] });
        queryClient.setQueryData(["auth", "me"], null);
      },
    }),
    [user, ready, queryClient],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
