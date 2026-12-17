import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { BrandLogo } from "@/components/BrandLogo";
import { useAuth } from "@/contexts/AuthContext";
import { getOrganizationAccess } from "@/lib/organizationAccess";

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const profile = await signIn(email, password);
      if (profile.role === "admin") navigate("/admin");
      else {
        const access = await getOrganizationAccess(profile.id);
        navigate(access ? "/organization" : profile.organization_id ? "/dashboard" : "/select-organization", { replace: true });
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to sign in. Please try again."); }
    finally { setBusy(false); }
  };
  return <NavigationShell><section className="mx-auto max-w-md rounded-3xl border border-emerald-100 bg-white p-7 shadow-sm sm:p-9">
    <div className="mb-6"><BrandLogo /></div>
    <h1 className="text-3xl font-extrabold text-slate-900">Welcome back</h1><p className="mt-2 text-slate-600">Sign in to your livelyLife account.</p>
    <form onSubmit={submit} className="mt-7 space-y-5">
      <label className="field-label">Email<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="field-input" /></label>
      <label className="field-label">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="field-input" /></label>
      <div className="-mt-3 text-right"><Link className="text-sm font-bold text-[#15803D] hover:underline" to="/forgot-password">Forgot password?</Link></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="primary-button w-full">{busy ? "Signing in…" : "Login"}</button>
    </form><p className="mt-6 text-center text-sm text-slate-600">New to livelyLife? <Link className="font-bold text-[#15803D]" to="/register">Register</Link></p>
  </section></NavigationShell>;
}
