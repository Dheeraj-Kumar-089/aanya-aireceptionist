import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { LayoutDashboard, MessageSquareHeart } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export function NavigationShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navItems = [
    { label: "Talk to Aanya", path: "/", icon: MessageSquareHeart },
    { label: "Staff Dashboard", path: "/dashboard", icon: LayoutDashboard },
  ];

  return (
    <div className="flex min-h-dvh w-full flex-col overflow-x-hidden bg-[#FAFAF9]">
      <header className="sticky top-0 z-30 border-b border-emerald-100 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" aria-label="Aanya Winter Care Home">
            <BrandLogo />
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
                    isActive
                      ? "bg-[#15803D] text-white"
                      : "text-slate-700 hover:bg-emerald-50 hover:text-[#15803D]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
