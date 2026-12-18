import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { useAuth, type EmailOtpType } from "@/contexts/AuthContext";

export default function Register() {
  const { signUp, verifyEmailOtp, resendEmailOtp } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    password: "",
  });
  const [step, setStep] = useState<"details" | "otp">("details");
  const [otpType, setOtpType] = useState<EmailOtpType>("signup");
  const [otp, setOtp] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const update =
    (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [key]: event.target.value });

  const submitDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);

    try {
      const nextOtpType = await signUp({
        full_name: form.full_name,
        phone: form.phone,
        email: form.email,
        password: form.password,
      });

      setOtpType(nextOtpType);
      setStep("otp");
      setNotice(`We sent a verification OTP to ${form.email.trim()}.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to register. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const submitOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (otp.trim().length < 6) {
      setError("Please enter the verification OTP sent to your email.");
      return;
    }

    setBusy(true);
    try {
      await verifyEmailOtp(form.email, otp, otpType);
      navigate("/select-organization", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Invalid or expired OTP. Please check and try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await resendEmailOtp(form.email, otpType);
      setNotice(`A new OTP has been sent to ${form.email.trim()}.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to resend OTP right now. Please wait a moment and try again."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <NavigationShell>
      <section className="mx-auto max-w-2xl rounded-3xl border border-sky-100 bg-white p-7 shadow-sm sm:p-9">
        {step === "details" ? (
          <>
            <h1 className="text-3xl font-extrabold text-slate-900">
              Create your client account
            </h1>
            <p className="mt-2 text-slate-600">
              Enter your details below. We will send a verification OTP to
              verify your email address.
            </p>

            <form onSubmit={submitDetails} className="mt-7 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field-label sm:col-span-2">
                  Full name
                  <input
                    required
                    autoComplete="name"
                    value={form.full_name}
                    onChange={update("full_name")}
                    className="field-input"
                  />
                </label>
                <label className="field-label">
                  Phone
                  <input
                    required
                    type="tel"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={update("phone")}
                    className="field-input"
                  />
                </label>
                <label className="field-label">
                  Email
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={update("email")}
                    className="field-input"
                  />
                </label>
                <label className="field-label sm:col-span-2">
                  Password
                  <input
                    required
                    minLength={6}
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={update("password")}
                    className="field-input"
                  />
                </label>
              </div>

              {error && (
                <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}

              <button disabled={busy} className="primary-button w-full">
                {busy ? "Creating account…" : "Create account & Send Email OTP"}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-600">
              Already registered?{" "}
              <Link className="font-bold text-sky-700 hover:underline" to="/login">
                Login
              </Link>
            </p>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-extrabold text-slate-900">
              Verify your email
            </h1>
            <p className="mt-2 text-slate-600">
              Enter the OTP code sent to{" "}
              <span className="font-bold text-slate-900">{form.email}</span>.
            </p>

            <form onSubmit={submitOtp} className="mt-7 space-y-5">
              <label className="field-label">
                Email OTP Code
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  placeholder="Enter OTP code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  className="field-input tracking-[0.25em] text-center text-lg font-bold"
                />
              </label>

              {notice && (
                <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
                  {notice}
                </p>
              )}
              {error && (
                <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}

              <button disabled={busy} className="primary-button w-full">
                {busy ? "Verifying OTP…" : "Verify Email & Continue"}
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={busy}
                className="font-bold text-sky-700 hover:underline disabled:opacity-50"
              >
                Resend OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("details");
                  setOtp("");
                  setError("");
                  setNotice("");
                }}
                disabled={busy}
                className="font-semibold text-slate-600 hover:underline"
              >
                Edit email / go back
              </button>
            </div>
          </>
        )}
      </section>
    </NavigationShell>
  );
}
