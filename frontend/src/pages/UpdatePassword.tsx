import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound } from "lucide-react";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export default function UpdatePassword() {
  const navigate = useNavigate();
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (newPassword.length < 8) {
      setError("Your new password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    toast.success("Password updated. Sign in with your new password.");
    await supabase.auth.signOut();
    navigate("/login", { replace: true });
  };

  return <NavigationShell><section className="mx-auto max-w-md rounded-3xl border border-emerald-100 bg-white p-7 shadow-sm sm:p-9">
    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-[#15803D]"><KeyRound size={22}/></span>
    <h1 className="mt-5 text-3xl font-extrabold text-slate-900">Choose a new password</h1>
    {recoveryReady ? <>
      <p className="mt-2 text-slate-600">Use at least 8 characters, then confirm your new password.</p>
      <form onSubmit={submit} className="mt-6 space-y-5">
        <label className="field-label">New Password<input required minLength={8} type="password" autoComplete="new-password" className="field-input" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
        <label className="field-label">Confirm New Password<input required minLength={8} type="password" autoComplete="new-password" className="field-input" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button disabled={busy} className="primary-button w-full">{busy ? "Updating..." : "Update password"}</button>
      </form>
    </> : <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm leading-6 text-amber-950"><p>This password reset link is invalid or has expired. Request a new link to continue.</p><Link to="/forgot-password" className="mt-2 inline-block font-bold text-emerald-800 underline">Request a new reset link</Link></div>}
  </section></NavigationShell>;
}
