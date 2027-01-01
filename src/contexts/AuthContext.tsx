import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { backendUploadUrl, needsDirectUpload } from '../lib/upload-media';
import {
  isAuthorizedFirebaseAccount,
  validateAdminLoginAttempt,
} from '../lib/auth-policy';

export type UserRole =
  | 'administrador'
  | 'gestor_comercial'
  | 'consultor_comercial'
  | 'operacional';

export interface Profile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: Profile | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  isDemoSession: boolean;
  showDemoData: boolean;
  baseDomain: string;
  setShowDemoData: (value: boolean) => void;
  signInWithCredentials: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  apiFetchBlob: (url: string) => Promise<Blob>;
  apiUploadMedia: (payload: { filename: string; mimeType: string; dataBase64: string }) => Promise<{ url: string; mimeType: string }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const ADMIN_SESSION_STORAGE_KEY = 'foco_admin_session_token';

function readStoredAdminSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveStoredAdminSessionToken(token: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_SESSION_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

function clearStoredAdminSessionToken() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function isAdminSessionTokenExpired(token: string, skewSeconds = 30): boolean {
  if (!token || !token.startsWith('admin-session.')) return true;
  const body = token.slice('admin-session.'.length);
  const parts = body.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return true;
  try {
    const base64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded)) as { exp?: unknown };
    if (typeof decoded.exp !== 'number') return true;
    const now = Math.floor(Date.now() / 1000);
    return decoded.exp <= now + skewSeconds;
  } catch {
    return true;
  }
}

function getFirebaseAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

function isProviderDisabledFirebaseError(err: unknown): boolean {
  const code = getFirebaseAuthErrorCode(err);
  return (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/admin-restricted-operation'
  );
}

function mapFirebaseAuthError(err: unknown): string {
  const code = getFirebaseAuthErrorCode(err);
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Credenciais inválidas no Firebase Auth. Verifique se a conta autorizada possui a senha configurada corretamente.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já existe no Firebase Auth com outro método ou senha. Redefina a senha no Console do Firebase (Authentication > Users) para concluir o acesso.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns instantes antes de tentar novamente.';
    case 'auth/network-request-failed':
      return 'Falha de conexão com a autenticação. Verifique sua internet e tente novamente.';
    default:
      return err instanceof Error ? err.message : 'Falha na autenticação.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showDemoData, setShowDemoData] = useState(false);
  const [baseDomain, setBaseDomain] = useState('linkfoco.vercel.app');

  const syncProfile = useCallback(async (user: User) => {
    const providerIds = user.providerData.map((p) => p.providerId).filter(Boolean);
    const policyCheck = isAuthorizedFirebaseAccount({
      email: user.email,
      providerIds,
    });

    if (!policyCheck.allowed) {
      await signOut(auth).catch(() => undefined);
      throw new Error(policyCheck.error || 'Acesso bloqueado.');
    }

    const token = await user.getIdToken();
    clearStoredAdminSessionToken();
    setIdToken(token);
    const res = await fetch('/api/me', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await res.json();
    if (!res.ok) {
      await signOut(auth).catch(() => undefined);
      throw new Error(data.error || 'Não foi possível validar sua conta.');
    }
    setProfile(data.profile);
    if (data.baseDomain) setBaseDomain(data.baseDomain);
    setShowDemoData(false);
  }, []);

  const restoreServerAdminSession = useCallback(async (): Promise<boolean> => {
    const storedToken = readStoredAdminSessionToken();
    if (!storedToken || isAdminSessionTokenExpired(storedToken)) {
      if (storedToken) {
        clearStoredAdminSessionToken();
      }
      return false;
    }

    try {
      const res = await fetch('/api/me', {
        headers: {
          Authorization: `Bearer ${storedToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.profile) {
        clearStoredAdminSessionToken();
        return false;
      }
      const nextToken =
        typeof data.refreshedToken === 'string' && data.refreshedToken.startsWith('admin-session.')
          ? data.refreshedToken
          : storedToken;
      saveStoredAdminSessionToken(nextToken);
      setIdToken(nextToken);
      setProfile(data.profile);
      if (data.baseDomain) setBaseDomain(data.baseDomain);
      setShowDemoData(false);
      setAuthError(null);
      return true;
    } catch {
      return false;
    }
  }, []);

  const authenticateViaServerSession = useCallback(
    async (normalizedEmail: string, password: string): Promise<boolean> => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: normalizedEmail,
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token || !data?.profile) {
        throw new Error(data.error || 'Acesso bloqueado: credenciais não autorizadas.');
      }
      saveStoredAdminSessionToken(data.token);
      setIdToken(data.token);
      setProfile(data.profile);
      if (data.baseDomain) setBaseDomain(data.baseDomain);
      setShowDemoData(false);
      setAuthError(null);
      return true;
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        const providerIds = user.providerData.map((p) => p.providerId).filter(Boolean);
        const policyCheck = isAuthorizedFirebaseAccount({
          email: user.email,
          providerIds,
        });

        if (!policyCheck.allowed) {
          await signOut(auth).catch(() => undefined);
          clearStoredAdminSessionToken();
          setFirebaseUser(null);
          setProfile(null);
          setIdToken(null);
          setAuthError(
            policyCheck.error || 'Acesso bloqueado: conta não autorizada.'
          );
          setLoading(false);
          return;
        }

        setFirebaseUser(user);
        try {
          setAuthError(null);
          await syncProfile(user);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Falha na autenticação.');
          setFirebaseUser(null);
          setProfile(null);
          setIdToken(null);
        }
      } else {
        setFirebaseUser(null);
        const restored = await restoreServerAdminSession();
        if (!restored) {
          setProfile(null);
          setIdToken(null);
        }
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [restoreServerAdminSession, syncProfile]);

  const signInWithCredentials = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      const validation = validateAdminLoginAttempt(email, password);
      if (!validation.ok) {
        setAuthError(validation.error);
        return false;
      }

      setSigningIn(true);
      setAuthError(null);
      try {
        let firebaseTimeout: number | undefined;
        const firebaseSignIn = signInWithEmailAndPassword(
          auth,
          validation.normalizedEmail,
          password
        );
        const firebaseTimeoutPromise = new Promise<never>((_, reject) => {
          firebaseTimeout = window.setTimeout(
            () => reject({ code: 'auth/network-request-failed' }),
            5_000
          );
        });
        let cred: Awaited<ReturnType<typeof signInWithEmailAndPassword>>;
        try {
          cred = await Promise.race([firebaseSignIn, firebaseTimeoutPromise]);
        } finally {
          if (firebaseTimeout !== undefined) window.clearTimeout(firebaseTimeout);
        }
        await syncProfile(cred.user);
        return true;
      } catch (err) {
        const code = getFirebaseAuthErrorCode(err);
        if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
          try {
            const created = await createUserWithEmailAndPassword(
              auth,
              validation.normalizedEmail,
              password
            );
            await syncProfile(created.user);
            return true;
          } catch (createErr) {
            // Uma tentativa de criar uma conta pode falhar porque ela já
            // existe no Firebase. Isso não invalida a sessão administrativa
            // própria, que é a fonte de verdade para este painel.
            try {
              return await authenticateViaServerSession(
                validation.normalizedEmail,
                password
              );
            } catch (serverErr) {
              setAuthError(
                serverErr instanceof Error
                  ? serverErr.message
                  : mapFirebaseAuthError(createErr)
              );
              return false;
            }
          }
        }

        // A conta pode existir no Firebase com uma credencial antiga ou com
        // provedor de e-mail desabilitado. Nesses casos, a credencial do
        // administrador continua sendo validada pelo endpoint interno; não
        // interrompemos o login por um estado legado do Firebase.
        try {
          return await authenticateViaServerSession(
            validation.normalizedEmail,
            password
          );
        } catch (serverErr) {
          setAuthError(
            serverErr instanceof Error
              ? serverErr.message
              : mapFirebaseAuthError(err)
          );
          return false;
        }
      } finally {
        setSigningIn(false);
      }
    },
    [authenticateViaServerSession, syncProfile]
  );

  const logout = useCallback(async () => {
    clearStoredAdminSessionToken();
    await signOut(auth).catch(() => undefined);
    setFirebaseUser(null);
    setProfile(null);
    setIdToken(null);
    setShowDemoData(false);
    setAuthError(null);
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }

      let activeToken = idToken;
      if (firebaseUser) {
        activeToken = await firebaseUser.getIdToken();
      } else {
        if (!activeToken) {
          activeToken = readStoredAdminSessionToken();
        }
        if (activeToken && activeToken.startsWith('admin-session.') && isAdminSessionTokenExpired(activeToken)) {
          clearStoredAdminSessionToken();
          setIdToken(null);
          setProfile(null);
          setAuthError('Sua sessão expirou. Faça login novamente.');
          throw new Error('Sessão expirada. Faça login novamente.');
        }
      }
      if (activeToken) {
        headers.set('Authorization', `Bearer ${activeToken}`);
      }

      const response = await fetch(url, {
        ...options,
        headers,
      });
      const rawText = await response.text().catch(() => '');
      let json: Record<string, unknown> = {};
      let parseFailed = false;
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === 'object') {
            json = parsed as Record<string, unknown>;
          } else {
            parseFailed = true;
          }
        } catch {
          parseFailed = true;
        }
      }
      const errObj = json.error as { status?: string } | string | undefined;
      if (
        response.status === 429 ||
        json.code === 'GMP_QUOTA_EXCEEDED' ||
        (typeof errObj === 'object' && errObj?.status === 'RESOURCE_EXHAUSTED')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (response.status === 401) {
        clearStoredAdminSessionToken();
        if (!firebaseUser) {
          setIdToken(null);
          setProfile(null);
          setAuthError('Sessão inválida ou expirada. Faça login novamente.');
        }
      }
      if (!response.ok) {
        const gatewayMsg =
          response.status === 502 || response.status === 503 || response.status === 504
            ? 'O servidor demorou demais para responder e a operação não foi concluída. Aguarde alguns segundos e tente novamente — nenhum dado foi perdido.'
            : '';
        const msg =
          typeof json.error === 'string' && json.error
            ? json.error
            : gatewayMsg ||
              'Não foi possível concluir a operação agora. Tente novamente em alguns instantes.';
        const error = new Error(msg) as Error & { candidates?: unknown; status?: number };
        // Payload estruturado (ex.: candidatas de ficha do Google) para a
        // tela oferecer a confirmação sem nova requisição.
        if (Array.isArray(json.candidates)) error.candidates = json.candidates;
        error.status = response.status;
        throw error;
      }
      if (parseFailed || !rawText.trim()) {
        throw new Error('Resposta inválida do servidor ao processar a solicitação.');
      }
      return json as T;
    },
    [firebaseUser, idToken]
  );

  // Upload de mídia: payload grande (vídeo de capa, foto sem redução) não
  // cabe no proxy da Vercel (~4,5 MB) e ia recusado sem o editor perceber;
  // nesses casos vai direto ao backend, que libera CORS só para esta rota.
  const apiUploadMedia = useCallback(
    async (payload: { filename: string; mimeType: string; dataBase64: string }) => {
      const body = JSON.stringify(payload);
      const direct = needsDirectUpload(body.length)
        ? backendUploadUrl(window.location.hostname)
        : null;
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 120000);
      try {
        return await apiFetch<{ url: string; mimeType: string }>(direct || '/api/uploads', {
          method: 'POST',
          body,
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw new Error('O envio demorou demais e foi interrompido. Verifique a conexão e tente de novo — nada foi alterado.');
        }
        const status = (err as { status?: number })?.status;
        if (status === 413) {
          throw new Error('Arquivo grande demais para enviar de uma vez. Reduza a qualidade/tamanho e tente de novo.');
        }
        throw err;
      } finally {
        window.clearTimeout(timer);
      }
    },
    [apiFetch]
  );

  const apiFetchBlob = useCallback(
    async (url: string): Promise<Blob> => {
      let activeToken = idToken;
      if (firebaseUser) {
        activeToken = await firebaseUser.getIdToken();
      } else if (!activeToken) {
        activeToken = readStoredAdminSessionToken();
      }
      const headers = new Headers();
      if (activeToken) headers.set('Authorization', `Bearer ${activeToken}`);
      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(
          response.status === 502 || response.status === 503 || response.status === 504
            ? 'O servidor demorou demais para responder. Aguarde alguns segundos e tente novamente.'
            : 'Não foi possível concluir a operação agora. Tente novamente em alguns instantes.'
        );
      }
      return response.blob();
    },
    [firebaseUser, idToken]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        signingIn,
        authError,
        isDemoSession: false,
        showDemoData,
        baseDomain,
        setShowDemoData,
        signInWithCredentials,
        logout,
        apiFetch,
        apiFetchBlob,
        apiUploadMedia,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
