import type { SessionUser } from "../../shared/types/auth";
import { useRequestUiStore } from "~/stores/requestUi";

export function useAuth() {
  const app = useNuxtApp(),
    ui = useRequestUiStore();
  const user = useState<SessionUser | null>("auth-user", () => null);
  const checked = useState("auth-checked", () => false);
  const requestFetch = useRequestFetch();
  async function refreshSession() {
    const session = await requestFetch<{ user: SessionUser | null }>(
      "/api/auth/session",
      { retry: 0 },
    );
    user.value = session.user;
    checked.value = true;
  }
  function accept(session: { user: SessionUser | null }) {
    app.runWithContext(() => clearNuxtData());
    ui.$reset();
    user.value = session.user;
    checked.value = true;
  }
  async function login(email: string, password: string) {
    const session = await $fetch<{ user: SessionUser }>("/api/auth/login", {
      method: "POST",
      body: { email, password },
      retry: 0,
    });
    accept(session);
  }
  async function register(input: {
    name: string;
    company: string;
    email: string;
    password: string;
  }) {
    const session = await $fetch<{ user: SessionUser }>("/api/auth/register", {
      method: "POST",
      body: input,
      retry: 0,
    });
    accept(session);
  }
  async function logout() {
    await $fetch("/api/auth/logout", { method: "POST", retry: 0 });
    accept({ user: null });
  }
  async function updateUser(input: { name: string; email: string }) {
    user.value = (
      await $fetch<{ user: SessionUser }>("/api/auth/profile", {
        method: "PATCH",
        body: input,
        retry: 0,
      })
    ).user;
  }
  return { user, checked, refreshSession, login, register, logout, updateUser };
}
