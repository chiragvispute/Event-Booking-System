import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import apiClient, {
  TOKEN_STORAGE_KEY,
  UNAUTHORIZED_EVENT,
  USER_STORAGE_KEY
} from "../api/client";
import type { AuthResponse, User } from "../types";

interface Credentials {
  email: string;
  password: string;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  login: (credentials: Credentials) => Promise<void>;
  register: (credentials: Credentials) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isUser(value: unknown): value is User {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  const role = candidate.role;

  return (
    typeof candidate.id === "string" &&
    typeof candidate.email === "string" &&
    (role === "USER" || role === "ADMIN") &&
    typeof candidate.createdAt === "string"
  );
}

function getStoredAuth(): { token: string | null; user: User | null } {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  const serializedUser = localStorage.getItem(USER_STORAGE_KEY);

  if (!token || !serializedUser) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    return { token: null, user: null };
  }

  try {
    const user: unknown = JSON.parse(serializedUser);
    if (isUser(user)) {
      return { token, user };
    }
  } catch {
    // Invalid persisted data is cleared below.
  }

  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  return { token: null, user: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [storedAuth] = useState(getStoredAuth);
  const [user, setUser] = useState<User | null>(storedAuth.user);
  const [token, setToken] = useState<string | null>(storedAuth.token);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    setUser(null);
    setToken(null);
  }, []);

  const login = useCallback(async (credentials: Credentials) => {
    const { data } = await apiClient.post<AuthResponse>("/auth/login", credentials);
    localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
  }, []);

  const register = useCallback(
    async (credentials: Credentials) => {
      await apiClient.post<{ user: User }>("/auth/register", credentials);
      await login(credentials);
    },
    [login]
  );

  useEffect(() => {
    const handleUnauthorized = () => {
      setToken(null);
      setUser(null);
    };

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  const value = useMemo(
    () => ({ user, token, login, register, logout }),
    [user, token, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
