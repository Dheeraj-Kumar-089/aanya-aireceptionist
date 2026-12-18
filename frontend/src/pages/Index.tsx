import { Link } from "react-router-dom";
import { ArrowUpRight, Building2, UsersRound, MessageCircle, BarChart3, ShieldCheck, Sparkles, ArrowRight, LogIn } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export default function Index() {
  return (
    <main className="min-h-dvh overflow-x-hidden bg-[#FAFAF9] pb-[env(safe-area-inset-bottom)] text-slate-800">
      <header className="border-b border-emerald-100 bg-white/85 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex min-h-[78px] max-w-7xl items-center justify-between gap-4 px-3 sm:px-8">
          <Link to="/" className="flex shrink-0 items-center" aria-label="livelyLife home">
            <BrandLogo />
          </Link>
          <nav className="hidden items-center gap-1 md:flex lg:gap-2">
            <Link to="/login" className="rounded-xl px-3 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100">Log In</Link>
            <Link to="/organization/register" aria-label="Register/Login as Organization" className="rounded-xl bg-[#15803D] px-3 py-3 text-sm font-bold text-white transition hover:bg-green-800 lg:px-4"><span className="lg:hidden">Organization</span><span className="hidden lg:inline">Register/Login as Organization</span></Link>
            <Link to="/register?role=client" aria-label="Register/Login as Client" className="rounded-xl border border-[#0F766E] px-3 py-3 text-sm font-bold text-[#0F766E] transition hover:bg-teal-50 lg:px-4"><span className="lg:hidden">Client</span><span className="hidden lg:inline">Register/Login as Client</span></Link>
          </nav>
          <div className="flex gap-2 md:hidden">
            <Link aria-label="Log In" to="/login" className="rounded-xl border border-slate-200 bg-white p-3 text-slate-700"><LogIn size={20}/></Link>
            <Link aria-label="Register or login as organization" to="/organization/register" className="rounded-xl bg-[#15803D] p-3 text-white"><Building2 size={20}/></Link>
            <Link aria-label="Register or login as client" to="/register?role=client" className="rounded-xl border border-[#0F766E] p-3 text-[#0F766E]"><UsersRound size={20}/></Link>
          </div>
        </div>
      </header>

      <Link to="/community" className="group block border-y border-amber-200 bg-amber-50 text-emerald-950 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-amber-400" aria-label="Explore the livelyLife Global Community">
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center gap-3 px-4 py-3 sm:min-h-[88px] sm:gap-4 sm:px-8">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-800 text-amber-100 sm:h-12 sm:w-12"><Sparkles size={23}/></span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold leading-5 sm:text-base">Explore the livelyLife Global Community</span><span className="mt-0.5 block text-xs font-medium leading-5 text-slate-700 sm:text-sm">Read real wellness stories, daily habits &amp; community wisdom <span aria-hidden="true">→</span></span></span>
          <span className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-emerald-800 px-4 text-sm font-extrabold text-white shadow-sm transition group-hover:bg-emerald-900 sm:px-5">Explore Community <ArrowRight size={17}/></span>
        </div>
      </Link>

      <section className="relative overflow-hidden px-5 pb-20 pt-16 sm:px-8 sm:pb-28 sm:pt-24">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full border-[48px] border-emerald-100/60" />
        <div className="pointer-events-none absolute -bottom-36 -left-20 h-96 w-96 rounded-full border-[56px] border-teal-50" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1.15fr_.85fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-white px-4 py-2 text-sm font-semibold text-[#0F766E]"><ShieldCheck size={16}/> A connected approach to wellbeing</span>
            <h1 className="mt-7 max-w-3xl text-4xl font-extrabold leading-[1.12] tracking-tight text-slate-900 sm:text-6xl">Wellness works better <span className="text-[#15803D]">together.</span></h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">livelyLife connects independent wellness organizations with their clients for seamless communication and tracking—bringing care plans, progress, and everyday wellbeing into one shared space.</p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link to="/organization/register" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-6 font-bold text-white shadow-lg shadow-green-900/10 transition hover:bg-green-800">Register/Login as Organization <ArrowUpRight size={18}/></Link>
              <Link to="/register?role=client" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-[#0F766E] bg-white px-6 font-bold text-[#0F766E] transition hover:bg-teal-50">Register/Login as Client <ArrowUpRight size={18}/></Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div className="absolute -inset-5 rounded-[2.5rem] bg-emerald-100/70 rotate-3" />
            <div className="relative rounded-[2rem] border border-emerald-100 bg-white p-7 shadow-xl shadow-emerald-900/10 sm:p-9">
              <div className="flex items-center justify-between">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-[#15803D]"><MessageCircle size={28}/></div>
                <span className="rounded-full bg-teal-50 px-3 py-1.5 text-xs font-bold text-[#0F766E]">One connected journey</span>
              </div>
              <h2 className="mt-7 text-2xl font-extrabold text-slate-900">A clearer path to feeling well</h2>
              <p className="mt-3 leading-7 text-slate-600">Keep conversations and progress connected between the people providing wellness guidance and the people putting it into practice.</p>
              <div className="mt-8 space-y-4">
                <div className="flex items-center gap-4 rounded-2xl bg-[#FAFAF9] p-4"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-[#15803D]"><Building2 size={20}/></span><div><p className="font-bold text-slate-800">Organizations</p><p className="text-sm text-slate-500">Coordinate care and follow-up</p></div></div>
                <div className="flex items-center gap-4 rounded-2xl bg-[#FAFAF9] p-4"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-[#0F766E]"><BarChart3 size={20}/></span><div><p className="font-bold text-slate-800">Clients</p><p className="text-sm text-slate-500">Stay connected to personal progress</p></div></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <footer className="flex flex-col items-center justify-center gap-3 border-t border-emerald-100 bg-white px-5 py-6 text-center sm:flex-row sm:gap-5">
        <BrandLogo />
        <span className="text-sm text-slate-500">Better connected, healthier together.</span>
      </footer>
    </main>
  );
}
