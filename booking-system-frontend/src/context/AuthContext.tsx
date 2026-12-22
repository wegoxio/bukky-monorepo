'use client';

import { authService } from '@/modules/auth/services/auth.service';
import {
  clearSessionTokens,
  getAccessToken,
  onAccessTokenChange,
  setAccessToken,
  syncCsrfTokenFromCookie,
} from '@/modules/auth/services/auth-session.service';
import { refreshAccessTokenWithStoredRefreshToken } from '@/modules/http/services/api';
import { queueOnboardingAutoStart } from '@/modules/onboarding/utils/onboarding-auto-start';
import {
  AuthMfaChallengeResponse,
  CompleteMfaLoginPayload,
  LoginPayload,
} from '@/types/auth.types';
import { User } from '@/types/user.types';
import { toast } from 'react-hot-toast';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (data: LoginPayload) => Promise<AuthMfaChallengeResponse | null>;
  completeMfaLogin: (data: CompleteMfaLoginPayload) => Promise<void>;
  logout: () => Promise<void>;
  logoutAllSessions: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Si el servidor no responde de forma concluyente, reintentamos la restauracion
// antes de cerrar la sesion: un fallo transitorio de red no debe expulsar al usuario.
const SESSION_RESTORE_RETRY_DELAYS_MS = [500];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(getAccessToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const hasInitializedRef = useRef(false);

  const completeAccessLogin = useCallback(
    async (accessToken: string, options?: { autoStartOnboarding?: boolean }) => {
      setAccessToken(accessToken);
      syncCsrfTokenFromCookie();

      const me = await authService.getAuthenticatedUser(accessToken);
      if (options?.autoStartOnboarding) {
        queueOnboardingAutoStart(me.id);
      }
      setUser(me);
      toast.success(`Bienvenido, ${me.name}.`);
    },
    [],
  );

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await authService.logout();
    } catch {
      // No bloqueamos logout local si backend no responde.
    } finally {
      clearSessionTokens();
      setUser(null);
      setIsLoggingOut(false);
      toast.success('Sesión cerrada.');
    }
  }, []);

  const logoutAllSessions = useCallback(async () => {
    const activeToken = getAccessToken();
    if (!activeToken) {
      await logout();
      return;
    }

    setIsLoggingOut(true);
    try {
      await authService.logoutAll(activeToken);
      clearSessionTokens();
      setUser(null);
      toast.success('Todas las sesiones fueron cerradas.');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudieron cerrar todas las sesiones.';
      toast.error(message);
      throw error;
    } finally {
      setIsLoggingOut(false);
    }
  }, [logout]);

  const login = useCallback(
    async ({ email, password, captcha_token }: LoginPayload) => {
      setIsLoading(true);
      try {
        const response = await authService.login({
          email,
          password,
          captcha_token,
        });

        if ('mfa_required' in response) {
          toast.success('Verifica tu identidad para continuar.');
          return response;
        }

        await completeAccessLogin(response.access_token, {
          autoStartOnboarding: response.first_login === true,
        });
        return null;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'No se pudo iniciar sesión.';
        toast.error(message);
        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    [completeAccessLogin],
  );

  const completeMfaLogin = useCallback(
    async (payload: CompleteMfaLoginPayload) => {
      setIsLoading(true);
      try {
        const response = await authService.completeMfaLogin(payload);
        await completeAccessLogin(response.access_token, {
          autoStartOnboarding: response.first_login === true,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'No se pudo verificar el código.';
        toast.error(message);
        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    [completeAccessLogin],
  );

  const refreshUser = useCallback(async () => {
    const activeToken = getAccessToken();
    if (!activeToken) return;

    const me = await authService.getAuthenticatedUser(activeToken);
    setUser(me);
  }, []);

  useEffect(() => {
    const unsubscribe = onAccessTokenChange((nextToken) => {
      setToken(nextToken);
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    const restoreSession = async () => {
      try {
        const activeToken = getAccessToken();
        if (activeToken) {
          try {
            const me = await authService.getAuthenticatedUser(activeToken);
            setUser(me);
            return;
          } catch {
            // El access token puede haber expirado entre navegaciones. En ese caso
            // continuamos con la rotación segura mediante la cookie de refresh.
          }
        }

        const outcome = await refreshAccessTokenWithStoredRefreshToken();

        if (outcome.status === 'refreshed') {
          const me = await authService.getAuthenticatedUser(outcome.accessToken);
          setUser(me);
          return;
        }

        if (outcome.status === 'unavailable') {
          // El servidor no respondio de forma concluyente: no es un rechazo de sesion.
          // Reintentamos antes de darla por cerrada para no expulsar al usuario por un
          // fallo transitorio (red inestable, 429, 5xx).
          for (const delayMs of SESSION_RESTORE_RETRY_DELAYS_MS) {
            await wait(delayMs);
            const retryOutcome = await refreshAccessTokenWithStoredRefreshToken();

            if (retryOutcome.status === 'refreshed') {
              const me = await authService.getAuthenticatedUser(retryOutcome.accessToken);
              setUser(me);
              return;
            }

            if (retryOutcome.status === 'invalid') break;
          }
        }

        setUser(null);
      } catch (error) {
        console.error('Error restaurando sesión:', error);
        clearSessionTokens();
        setUser(null);
      } finally {
        setIsLoading(false);
        hasInitializedRef.current = true;
      }
    };

    void restoreSession();
  }, []);

  useEffect(() => {
    if (!hasInitializedRef.current) return;
    if (isLoading || isLoggingOut) return;
    if (!token && user) {
      setUser(null);
      toast.error('Sesión expirada. Inicia sesión nuevamente.');
    }
  }, [isLoading, isLoggingOut, token, user]);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: !!token && !!user,
      isLoading,
      login,
      completeMfaLogin,
      logout,
      logoutAllSessions,
      refreshUser,
    }),
    [user, token, isLoading, login, completeMfaLogin, logout, logoutAllSessions, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }

  return context;
}
