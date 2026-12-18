import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, Compass, LogOut } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { TodaysSunshine } from '@/components/TodaysSunshine';
import { BrandLogo } from '@/components/BrandLogo';

const publicRoutes = new Set(['/', '/login', '/register', '/organization-register', '/organization/register', '/forgot-password', '/update-password']);

export const NavigationShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut, profile } = useAuth();
  const showAppNavigation = user !== null && !publicRoutes.has(location.pathname);
  const navItems = [
    { label: 'Overview', path: profile?.role === 'admin' ? '/admin' : '/dashboard', icon: Home },
    { label: 'Global Community', path: '/community', icon: Compass },
  ];

  return <div className="flex min-h-dvh w-full flex-col overflow-x-hidden bg-slate-50">
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 sm:flex-nowrap sm:px-4">
        {showAppNavigation ? <button type="button" className="flex min-h-11 shrink-0 items-center" onClick={() => navigate('/dashboard')} aria-label="livelyLife overview"><BrandLogo /></button> : <div className="flex min-h-11 shrink-0 items-center" aria-label="livelyLife"><BrandLogo /></div>}
        {showAppNavigation && <nav aria-label="Main navigation" className="order-3 flex w-full min-w-0 items-center gap-1 overflow-x-auto pb-1 sm:order-none sm:w-auto sm:flex-1 sm:justify-center sm:pb-0">
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return <button key={item.path} type="button" onClick={() => navigate(item.path)} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${isActive ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'}`}><Icon className="h-4 w-4"/><span>{item.label}</span></button>;
          })}
        </nav>}
        {showAppNavigation && <button type="button" onClick={() => void signOut()} className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-rose-50 hover:text-rose-800"><LogOut className="h-4 w-4"/><span>Log Out</span></button>}
      </div>
    </header>
    <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-4 sm:pt-6">
      {showAppNavigation && location.pathname !== '/dashboard' && <div className="mb-5"><TodaysSunshine /></div>}
      {children}
    </main>
  </div>;
};
