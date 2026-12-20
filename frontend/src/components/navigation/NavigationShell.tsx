import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Headset, SquaresFour } from "@phosphor-icons/react";
import { BrandLogo } from "@/components/BrandLogo";
import { MotionTabs } from "@/components/motion/MotionPrimitives";

interface TopCommandHeaderProps {
  subtitle?: string;
  rightSlot?: ReactNode;
}

export function TopCommandHeader({
  subtitle = "Winter Care Clinic",
  rightSlot,
}: TopCommandHeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const currentTab = location.pathname.startsWith("/dashboard")
    ? "dashboard"
    : "desk";

  return (
    <header className="sticky top-0 z-30 border-b border-[#D2DDD6] bg-white pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-[52px] w-full max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-5">
          <Link
            to="/"
            className="flex shrink-0 items-center focus-visible:outline-offset-4"
            aria-label="AANYA Winter Care Home"
          >
            <BrandLogo subtitle={subtitle} />
          </Link>

          <nav aria-label="Primary views" className="hidden md:flex">
            <MotionTabs
              layoutId="top-route-switcher"
              variant="underline"
              size="md"
              ariaLabel="Switch workspace view"
              value={currentTab}
              onChange={(val) =>
                navigate(val === "dashboard" ? "/dashboard" : "/")
              }
              options={[
                {
                  value: "desk",
                  label: (
                    <>
                      <Headset size={14} weight="regular" aria-hidden="true" />
                      Caller Desk
                    </>
                  ),
                },
                {
                  value: "dashboard",
                  label: (
                    <>
                      <SquaresFour size={14} weight="regular" aria-hidden="true" />
                      Staff Dashboard
                    </>
                  ),
                },
              ]}
            />
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden clinic-badge border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E] sm:inline-flex">
            Demo Data
          </span>
          {rightSlot}
        </div>
      </div>

      {/* Mobile compact route bar */}
      <nav
        aria-label="Mobile view switcher"
        className="flex border-t border-[#D2DDD6] bg-[#F4F7F5] px-4 md:hidden"
      >
        <MotionTabs
          layoutId="mobile-route-switcher"
          variant="underline"
          size="sm"
          ariaLabel="Switch mobile view"
          value={currentTab}
          onChange={(val) =>
            navigate(val === "dashboard" ? "/dashboard" : "/")
          }
          className="w-full"
          options={[
            {
              value: "desk",
              label: (
                <>
                  <Headset size={13} aria-hidden="true" />
                  Caller Desk
                </>
              ),
            },
            {
              value: "dashboard",
              label: (
                <>
                  <SquaresFour size={13} aria-hidden="true" />
                  Staff Dashboard
                </>
              ),
            },
          ]}
        />
      </nav>
    </header>
  );
}

export function NavigationShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh w-full flex-col overflow-x-hidden bg-[#F4F7F5]">
      <TopCommandHeader />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-5 sm:px-6">
        {children}
      </main>
    </div>
  );
}
