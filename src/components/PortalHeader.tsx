import { LayoutDashboard, LogOut } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useApp } from '../context/AppContext';
import { Link, useRouter } from '../lib/router';
import type { AuthUser } from '../types';

export function PortalHeader({
  user,
  logoUrl,
}: {
  user: AuthUser | null;
  logoUrl?: string;
}) {
  const { logout } = useApp();
  const { location, navigate } = useRouter();
  const isAdminRoute = location.pathname.replace(/\/+$/, '') === '/admin';

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="border-b border-ink/8 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-4">
        <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
          <BrandLogo logoUrl={logoUrl} imageClassName="h-10 w-14 sm:h-11 sm:w-16" />
        </Link>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isAdminRoute ? (
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-ink/12 px-3 py-1.5 text-[11.5px] font-semibold text-ink/65 transition hover:border-maroon/40 hover:text-maroon sm:px-3.5 sm:py-2 sm:text-[12px]"
            >
              View site
            </Link>
          ) : (
            user?.role === 'admin' && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-full border border-maroon/20 px-3 py-1.5 text-[11.5px] font-semibold text-maroon transition hover:border-maroon/45 hover:bg-maroon-soft sm:px-3.5 sm:py-2 sm:text-[12px]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Admin panel
              </Link>
            )
          )}
          <span className="hidden max-w-[180px] truncate text-[12px] text-ink/40 sm:block">
            {user?.email}
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold text-ink/50 transition hover:text-maroon sm:px-3 sm:py-2 sm:text-[12px]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
