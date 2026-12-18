import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { useAuth } from "@/contexts/AuthContext";

export default function Register() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", phone: "", email: "", password: "", join_permission_code: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.join_permission_code.trim()) {
      setError("Enter your Join Permission Code to create an account.");
      return;
    }
    setBusy(true);
    try {
      const authenticated = await signUp({ full_name: form.full_name, phone: form.phone, email: form.email, password: form.password, join_permission_code: form.join_permission_code.trim() });
      navigate(authenticated ? "/select-organization" : "/login", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to register. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return <NavigationShell><section className="mx-auto max-w-2xl rounded-3xl border border-emerald-100 bg-white p-7 shadow-sm sm:p-9">
    <h1 className="text-3xl font-extrabold text-slate-900">Create your client account</h1>
    <p className="mt-2 text-slate-600">Enter the Join Permission Code provided by livelyLife to unlock access to wellness organizations and the livelyLife Global Community.</p>
    <form onSubmit={submit} className="mt-7 space-y-5">
      <label className="field-label">Join Permission Code<input required autoComplete="off" value={form.join_permission_code} onChange={update("join_permission_code")} className="field-input" /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field-label sm:col-span-2">Full name<input required autoComplete="name" value={form.full_name} onChange={update("full_name")} className="field-input" /></label>
        <label className="field-label">Phone<input required type="tel" autoComplete="tel" value={form.phone} onChange={update("phone")} className="field-input" /></label>
        <label className="field-label">Email<input required type="email" autoComplete="email" value={form.email} onChange={update("email")} className="field-input" /></label>
        <label className="field-label sm:col-span-2">Password<input required minLength={6} type="password" autoComplete="new-password" value={form.password} onChange={update("password")} className="field-input" /></label>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="primary-button w-full">{busy ? "Checking code…" : "Create account"}</button>
    </form>
    <p className="mt-6 text-center text-sm text-slate-600">Already registered? <Link className="font-bold text-[#15803D]" to="/login">Login</Link></p>
  </section></NavigationShell>;
}
