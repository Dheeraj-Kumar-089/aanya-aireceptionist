import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { KeyRound, MailCheck } from "lucide-react";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { supabase } from "@/integrations/supabase/client";

const confirmation = "If an account exists with that email, we have sent a secure password reset link.";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: new URL("/update-password", window.location.origin).href,
      });
    } catch {
    } finally {
      setBusy(false);
      setSent(true);
    }
  };

  return <NavigationShell><section className="mx-auto max-w-md rounded-3xl border border-emerald-100 bg-white p-7 shadow-sm sm:p-9">
    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-[#15803D]"><KeyRound size={22}/></span>
    <h1 className="mt-5 text-3xl font-extrabold text-slate-900">Reset your password</h1>
    <p className="mt-2 text-slate-600">Enter the email address associated with your account and we&apos;ll send a secure reset link.</p>
    {sent ? <div role="status" className="mt-6 rounded-2xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900"><MailCheck size={19} className="mb-2"/>{confirmation}</div> : <form onSubmit={submit} className="mt-6 space-y-5">
      <label className="field-label">Email<input required type="email" autoComplete="email" className="field-input" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <button disabled={busy} className="primary-button w-full">{busy ? "Sending..." : "Send reset link"}</button>
    </form>}
    <p className="mt-6 text-center text-sm text-slate-600"><Link className="font-bold text-[#15803D] hover:underline" to="/login">Back to login</Link></p>
  </section></NavigationShell>;
}
