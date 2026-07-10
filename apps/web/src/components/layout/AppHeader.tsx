import { ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bot, FileText, LifeBuoy, LogIn, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { getCurrentUser, logout as logoutApi, type CurrentUser } from '../../features/auth/authApi';
import { AUTH_CHANGED_EVENT, ApiError, clearToken, getCachedAuthUser, getRefreshToken, getToken } from '../../lib/api';
import { openAiAssistant } from '../../lib/events';
import { PrimaryNav } from './PrimaryNav';

export function AppHeader() {
  const navigate = useNavigate();
  const [user, setUser] = useState<CurrentUser | null>(() => readCachedCurrentUser());
  const [checkingUser, setCheckingUser] = useState(() => Boolean(getToken() && !readCachedCurrentUser()));

  useEffect(() => {
    let cancelled = false;

    async function loadCurrentUser() {
      if (!getToken()) {
        setUser(null);
        setCheckingUser(false);
        return;
      }

      setCheckingUser(true);
      try {
        const currentUser = await getCurrentUser();
        if (!cancelled) {
          setUser(currentUser);
        }
      } catch (error) {
        if (!cancelled) {
          setUser(null);
        }
        if (error instanceof ApiError && error.status === 401) {
          clearToken();
        }
      } finally {
        if (!cancelled) {
          setCheckingUser(false);
        }
      }
    }

    function handleAuthChanged(event: Event) {
      const userFromEvent = event instanceof CustomEvent ? event.detail?.user : null;
      if (isCurrentUser(userFromEvent)) {
        setUser(userFromEvent);
        setCheckingUser(false);
        return;
      }
      void loadCurrentUser();
    }

    void loadCurrentUser();
    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    window.addEventListener('storage', loadCurrentUser);

    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
      window.removeEventListener('storage', loadCurrentUser);
    };
  }, []);

  async function logout() {
    const refreshToken = getRefreshToken();
    try {
      if (refreshToken) {
        await logoutApi(refreshToken);
      }
    } finally {
      clearToken();
      navigate('/login');
    }
  }

  return (
    <header className="border-b border-commerce-line bg-white">
      <div className="mx-auto flex min-h-[68px] w-full max-w-[1320px] flex-wrap items-center gap-x-3 px-4 sm:px-6 lg:flex-nowrap lg:px-8 xl:px-0">
        <Link
          to="/"
          aria-label="BuildGraph AI 홈"
          className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-md py-2 focus:outline-none focus:ring-4 focus:ring-blue-100"
        >
          <img
            src="/assets/brand/dazzajo-title.png"
            alt="BuildGraph AI"
            className="h-10 w-auto shrink-0 object-contain"
          />
          <span className="min-w-0">
            <span className="mt-0.5 hidden whitespace-nowrap text-[10px] font-bold leading-3 text-slate-600 sm:block">
              당신만을 위한 PC 견적 플랫폼
            </span>
          </span>
        </Link>

        <PrimaryNav
          isAdmin={user?.role === 'ADMIN'}
          className="order-last w-full border-t border-commerce-line lg:order-none lg:min-w-0 lg:flex-1 lg:border-t-0"
        />

        <div className="ml-auto flex shrink-0 items-center gap-1 py-2 sm:gap-1.5">
          <button
            type="button"
            aria-label="AI 견적 상담"
            onClick={() => openAiAssistant()}
            className="flex h-11 items-center gap-1.5 whitespace-nowrap rounded-md bg-brand-blue px-3 text-xs font-black text-white transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-100 active:bg-blue-800 sm:px-4"
          >
            <Bot size={16} aria-hidden="true" />
            <span className="hidden md:inline">AI 견적 상담</span>
          </button>
          <HeaderButton to="/my/quotes" icon={<FileText size={16} />} label="내 견적함" />
          <HeaderButton to="/support/new" icon={<LifeBuoy size={16} />} label="AS 접수" quiet />
          {user ? (
            <>
              <div
                className="hidden h-11 max-w-[150px] items-center gap-2 px-2 text-xs font-bold text-slate-600 xl:flex"
                aria-label={`${user.name || user.email} 계정`}
              >
                {user.role === 'ADMIN' ? <ShieldCheck size={16} className="shrink-0 text-slate-500" /> : <UserRound size={16} className="shrink-0 text-slate-500" />}
                <span className="truncate">{user.name || user.email}</span>
              </div>
              <button
                type="button"
                onClick={logout}
                aria-label="로그아웃"
                className="flex h-11 items-center gap-1 rounded-md border border-commerce-line bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-slate-400 hover:text-commerce-ink focus:outline-none focus:ring-4 focus:ring-blue-100 active:bg-slate-100"
              >
                <LogOut size={16} aria-hidden="true" />
                <span className="hidden 2xl:inline">로그아웃</span>
              </button>
            </>
          ) : checkingUser ? (
            <span className="hidden h-11 items-center px-2 text-xs font-bold text-slate-500 xl:flex" role="status">
              계정 확인 중
            </span>
          ) : (
            <HeaderButton to="/login" icon={<LogIn size={16} />} label="로그인" emphasized />
          )}
        </div>
      </div>
    </header>
  );
}

function isCurrentUser(value: unknown): value is CurrentUser {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.email === 'string' &&
    typeof candidate.name === 'string' &&
    (candidate.role === 'USER' || candidate.role === 'ADMIN')
  );
}

function readCachedCurrentUser() {
  const cachedUser = getCachedAuthUser();
  return isCurrentUser(cachedUser) && getToken() ? cachedUser : null;
}

function HeaderButton({
  to,
  icon,
  label,
  quiet = false,
  emphasized = false
}: {
  to: string;
  icon: ReactNode;
  label: string;
  quiet?: boolean;
  emphasized?: boolean;
}) {
  const tone = emphasized
    ? 'border border-commerce-ink bg-commerce-ink text-white hover:bg-slate-700'
    : quiet
      ? 'text-slate-700 hover:bg-slate-100 hover:text-commerce-ink'
      : 'border border-commerce-line bg-white text-slate-700 hover:border-slate-400 hover:text-commerce-ink';
  return (
    <Link
      to={to}
      aria-label={label}
      className={`flex h-11 items-center gap-1 whitespace-nowrap rounded-md px-3 text-xs font-bold transition focus:outline-none focus:ring-4 focus:ring-blue-100 active:bg-slate-100 ${tone}`}
    >
      <span aria-hidden="true">{icon}</span>
      <span className="hidden xl:inline">{label}</span>
    </Link>
  );
}
