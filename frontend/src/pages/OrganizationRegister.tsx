import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2, MailCheck, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, type EmailOtpType } from "@/contexts/AuthContext";

type TeamRole = "Master Admin" | "Instructors/Coaches" | "Metrics Team";
type TeamMember = { full_name: string; email: string; roles: TeamRole[] };
type MetricParameter = {
  key: string;
  name: string;
  unit: string;
  mode: "manual" | "computed";
  formula: string;
  assigned_role: "Client" | "Metrics Team" | null;
  kind: "input" | "derived";
  base: boolean;
};

const baseMetrics: MetricParameter[] = [
  { key: "weight_kg", name: "Weight", unit: "kg", mode: "manual", formula: "", assigned_role: "Client", kind: "input", base: true },
  { key: "height_cm", name: "Height", unit: "cm", mode: "manual", formula: "", assigned_role: "Client", kind: "input", base: true },
  { key: "bmi", name: "BMI", unit: "kg/m²", mode: "manual", formula: "", assigned_role: "Metrics Team", kind: "derived", base: false },
];
const roles: TeamRole[] = ["Master Admin", "Instructors/Coaches", "Metrics Team"];

function TagEditor({
  label,
  tags,
  onChange,
  placeholder,
}: {
  label: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder: string;
}) {
  const [value, setValue] = useState("");
  const add = () => {
    const tag = value.trim();
    if (tag && !tags.some((item) => item.toLowerCase() === tag.toLowerCase())) onChange([...tags, tag]);
    setValue("");
  };
  return (
    <div className="field-label">
      {label}
      <div className="mt-2 rounded-xl border border-slate-200 bg-white p-2 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100">
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900"
            >
              {tag}
              <button type="button" onClick={() => onChange(tags.filter((item) => item !== tag))} aria-label={`Remove ${tag}`}>
                <X size={14} />
              </button>
            </span>
          ))}
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                add();
              }
            }}
            onBlur={add}
            className="min-w-32 flex-1 border-0 px-2 py-1 text-sm outline-none"
            placeholder={placeholder}
          />
        </div>
      </div>
      <span className="mt-1 block text-xs font-normal text-slate-500">Type a value and press Enter to add a tag.</span>
    </div>
  );
}

export default function OrganizationRegister() {
  const navigate = useNavigate();
  const { verifyEmailOtp, resendEmailOtp, signOut } = useAuth();

  // Registration form state
  const [organizationName, setOrganizationName] = useState("");
  const [area, setArea] = useState("");
  const [district, setDistrict] = useState("");
  const [description, setDescription] = useState("");
  const [services, setServices] = useState<string[]>([]);
  const [products, setProducts] = useState<string[]>([]);
  const [phone, setPhone] = useState("");
  const [founder, setFounder] = useState("");
  const [verificationId, setVerificationId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [metrics, setMetrics] = useState<MetricParameter[]>(baseMetrics);
  const [customName, setCustomName] = useState("");
  const [customUnit, setCustomUnit] = useState("");

  // OTP step state
  const [step, setStep] = useState<"form" | "verify-otp">("form");
  const [pendingEmail, setPendingEmail] = useState("");
  const [otpType, setOtpType] = useState<EmailOtpType>("signup");
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const addTeamMember = () => setTeam([...team, { full_name: "", email: "", roles: ["Instructors/Coaches"] }]);
  const updateTeam = (index: number, key: "full_name" | "email", value: string) =>
    setTeam(team.map((member, i) => (i === index ? { ...member, [key]: value } : member)));

  const addMetric = (kind: "input" | "derived") => {
    const name = customName.trim();
    if (!name) return;
    const key =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "") || `metric_${Date.now()}`;
    if (["height_cm", "weight_kg"].includes(key) || metrics.some((metric) => metric.key === key)) {
      setError("Each parameter needs a unique name other than the reserved height and weight inputs.");
      return;
    }
    setMetrics([
      ...metrics,
      {
        key,
        name,
        unit: customUnit.trim(),
        mode: "manual",
        formula: "",
        assigned_role: kind === "input" ? "Client" : "Metrics Team",
        kind,
        base: false,
      },
    ]);
    setCustomName("");
    setCustomUnit("");
    setError("");
  };

  const updateMetric = (index: number, patch: Partial<MetricParameter>) =>
    setMetrics((items) =>
      items.map((item, i) => {
        if (i !== index || item.base) return item;
        const next = { ...item, ...patch };
        return next.kind === "input"
          ? { ...next, mode: "manual", assigned_role: "Client" }
          : { ...next, assigned_role: next.mode === "manual" ? "Metrics Team" : null };
      })
    );

  // Step 1: Validate org code, create user, and send 6-digit email OTP
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    const teamEmails = team.map((member) => member.email.trim().toLowerCase()).filter(Boolean);
    if (new Set(teamEmails).size !== teamEmails.length || teamEmails.includes(cleanEmail)) {
      const message = "Team member emails must be unique and different from the account email.";
      setError(message);
      toast.error(message);
      return;
    }

    setBusy(true);
    const setup = {
      organization_name: organizationName.trim(),
      area: area.trim(),
      district: district.trim(),
      description: description.trim(),
      services,
      products,
      phone: phone.trim(),
      founder: founder.trim(),
      verification_id: verificationId.trim(),
      team_members: team
        .map((member) => ({
          ...member,
          role: member.roles[0] ?? "Instructors/Coaches",
          email: member.email.trim().toLowerCase(),
        }))
        .filter((member) => member.email),
      metric_parameters: metrics.map(({ key, name, unit, mode, formula, assigned_role, kind, base }) => ({
        key,
        name,
        unit,
        mode,
        formula: formula || null,
        assigned_role,
        kind,
        base,
      })),
    };

    try {
      const { data: codeIsValid, error: verificationError } = await supabase.rpc("verify_join_permission_code", {
        p_code: verificationId.trim(),
        p_expected_type: "organization",
      });
      if (verificationError) throw new Error("Unable to verify the organization code. Please try again.");
      if (!codeIsValid) throw new Error("Verification ID is invalid, inactive, or already used.");

      const { data, error: signupError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: new URL("/organization/manage", window.location.origin).href,
          data: {
            full_name: founder.trim(),
            phone: phone.trim(),
            organization_setup: setup,
          },
        },
      });
      if (signupError) throw signupError;

      // Guard against already-registered emails (Supabase returns empty identities)
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        throw new Error("An account with this email already exists. Please sign in instead.");
      }

      let nextOtpType: EmailOtpType = "signup";
      if (data.session) {
        // Mirror AuthContext.signUp: sign out unverified session and trigger explicit Email OTP
        await signOut();
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: { shouldCreateUser: false },
        });
        if (otpError) throw otpError;
        nextOtpType = "email";
      }

      setPendingEmail(cleanEmail);
      setOtpType(nextOtpType);
      setOtp("");
      setResendCooldown(60);
      setStep("verify-otp");
      toast.success("Verification code sent! Enter the 6-digit OTP sent to your email.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Organization registration could not be completed.";
      const verificationFailure = /verification (code|id)|database error saving new user/i.test(message);
      const displayMessage = verificationFailure ? "Verification ID is invalid, inactive, or already used." : message;
      setError(displayMessage);
      toast.error(displayMessage);
    } finally {
      setBusy(false);
    }
  };

  // Step 2: Verify the 6-digit OTP and enter the organization dashboard
  const handleVerifyOtp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      const message = "Please enter the 6-digit verification code sent to your email.";
      setError(message);
      toast.error(message);
      return;
    }

    setBusy(true);
    try {
      await verifyEmailOtp(pendingEmail, cleanOtp, otpType);
      toast.success("Email verified! Your organization is approved.");
      navigate("/organization/manage", { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid or expired OTP. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending) return;
    setError("");
    setResending(true);
    try {
      await resendEmailOtp(pendingEmail, otpType);
      setResendCooldown(60);
      toast.success("A new 6-digit verification code has been sent to your email.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not resend verification code. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setResending(false);
    }
  };

  return (
    <NavigationShell>
      <div className="mx-auto max-w-4xl">
        <div className="mb-7 flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-[#15803D]">
            {step === "verify-otp" ? <MailCheck size={24} /> : <Building2 size={24} />}
          </span>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[.16em] text-[#0F766E]">
              {step === "verify-otp" ? "Email verification" : "Organization setup"}
            </p>
            <h1 className="text-3xl font-extrabold text-slate-900">
              {step === "verify-otp" ? "Verify your organization email" : "Register your organization"}
            </h1>
          </div>
        </div>

        {step === "verify-otp" ? (
          <form onSubmit={handleVerifyOtp} className="mx-auto max-w-lg rounded-2xl border border-emerald-100 bg-white p-6 sm:p-8 space-y-5">
            <div>
              <h2 className="section-title">Enter 6-digit OTP</h2>
              <p className="mt-2 text-sm text-slate-600">
                We sent a 6-digit verification code to <strong className="text-slate-900">{pendingEmail}</strong>. Enter it below to
                complete your organization setup.
              </p>
            </div>

            <label className="field-label block">
              Verification code
              <input
                required
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="field-input mt-1 text-center text-2xl font-bold tracking-[0.4em]"
              />
            </label>

            {error && (
              <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
                {error}
              </p>
            )}

            <button disabled={busy || otp.length !== 6} className="primary-button w-full">
              {busy ? "Verifying email…" : "Verify & continue to dashboard"}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={resendCooldown > 0 || resending}
                className="inline-flex items-center gap-2 font-semibold text-[#15803D] disabled:cursor-not-allowed disabled:text-slate-400"
              >
                <RefreshCw size={15} className={resending ? "animate-spin" : ""} />
                {resending ? "Resending…" : resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Resend code"}
              </button>
              <Link to="/login" className="font-semibold text-slate-600 hover:text-slate-900">
                Already verified? Sign in
              </Link>
            </div>
          </form>
        ) : (
          <form onSubmit={submit} className="space-y-6">
            <section className="rounded-2xl border border-emerald-100 bg-white p-6 sm:p-8">
              <h2 className="section-title">Organization details</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="field-label sm:col-span-2">
                  Organization name
                  <input
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    className="field-input"
                    autoComplete="organization"
                  />
                </label>
                <label className="field-label">
                  Area / Locality
                  <input
                    required
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="field-input"
                    placeholder="Neighborhood or locality"
                  />
                </label>
                <label className="field-label">
                  District
                  <input required value={district} onChange={(e) => setDistrict(e.target.value)} className="field-input" />
                </label>
                <label className="field-label sm:col-span-2">
                  Description
                  <textarea
                    required
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="field-input"
                    placeholder="Tell clients about your organization"
                  />
                </label>
                <TagEditor label="Services offered" tags={services} onChange={setServices} placeholder="Add a service" />
                <TagEditor label="Products offered" tags={products} onChange={setProducts} placeholder="Add a product" />
                <label className="field-label">
                  Organization phone
                  <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="field-input" autoComplete="tel" />
                </label>
                <label className="field-label">
                  Founder / Master Admin name
                  <input required value={founder} onChange={(e) => setFounder(e.target.value)} className="field-input" autoComplete="name" />
                </label>
                <label className="field-label sm:col-span-2">
                  LivelyLife verification ID
                  <input required value={verificationId} onChange={(e) => setVerificationId(e.target.value)} className="field-input" autoComplete="off" />
                </label>
                <label className="field-label">
                  Account email
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" autoComplete="email" />
                </label>
                <label className="field-label">
                  Password
                  <input
                    required
                    minLength={6}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="field-input"
                    autoComplete="new-password"
                  />
                </label>
              </div>
            </section>

            <section className="rounded-2xl border border-emerald-100 bg-white p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="section-title">Team member management</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Add teammates by name, email, and responsibility. They can connect after creating an account with that email.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addTeamMember}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-200 px-4 font-bold text-[#15803D] hover:bg-emerald-50"
                >
                  <Plus size={18} /> Add member
                </button>
              </div>
              <div className="mt-5 space-y-3">
                {team.map((member, index) => (
                  <div key={index} className="grid gap-3 rounded-xl bg-[#FAFAF9] p-4 sm:grid-cols-[1fr_1fr_auto]">
                    <label className="field-label">
                      Full name
                      <input
                        required
                        value={member.full_name}
                        onChange={(e) => updateTeam(index, "full_name", e.target.value)}
                        className="field-input"
                      />
                    </label>
                    <label className="field-label">
                      Email
                      <input
                        required
                        type="email"
                        value={member.email}
                        onChange={(e) => updateTeam(index, "email", e.target.value)}
                        className="field-input"
                      />
                    </label>
                    <button
                      type="button"
                      aria-label="Remove team member"
                      onClick={() => setTeam(team.filter((_, i) => i !== index))}
                      className="self-end rounded-xl p-3 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 size={19} />
                    </button>
                    <fieldset className="sm:col-span-3">
                      <legend className="field-label mb-2">Team roles (select all that apply)</legend>
                      <div className="flex flex-wrap gap-4">
                        {roles
                          .filter((role) => role !== "Master Admin")
                          .map((teamRole) => (
                            <label key={teamRole} className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                              <input
                                type="checkbox"
                                checked={member.roles.includes(teamRole)}
                                onChange={(event) =>
                                  setTeam((rows) =>
                                    rows.map((row, i) =>
                                      i === index
                                        ? {
                                            ...row,
                                            roles: event.target.checked
                                              ? [...row.roles, teamRole]
                                              : row.roles.filter((item) => item !== teamRole),
                                          }
                                        : row
                                    )
                                  )
                                }
                                className="h-4 w-4 accent-emerald-700"
                              />
                              {teamRole}
                            </label>
                          ))}
                      </div>
                    </fieldset>
                  </div>
                ))}
                {team.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">
                    No additional team members added.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-emerald-100 bg-white p-6 sm:p-8">
              <h2 className="section-title">Wellness parameters</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Client baselines are fixed source inputs. Derived metrics are configured separately for automatic calculation or Metrics Team entry.
              </p>
              {[
                {
                  kind: "input" as const,
                  title: "1. Client baseline & source inputs",
                  help: "Height and weight are fixed raw baselines entered by clients from their dashboard.",
                },
                {
                  kind: "derived" as const,
                  title: "2. Derived & calculated outputs",
                  help: "Choose automatic calculation from client inputs or direct entry by the Metrics Team.",
                },
              ].map((group) => (
                <div key={group.kind} className="mt-5 rounded-2xl border border-slate-100 p-4">
                  <h3 className="font-bold text-slate-900">{group.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">{group.help}</p>
                  <div className="mt-3 space-y-2">
                    {metrics.map(
                      (metric, index) =>
                        metric.kind === group.kind && (
                          <article key={`${metric.key}-${index}`} className="rounded-xl bg-[#FAFAF9] p-3">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <b>
                                  {metric.name}
                                  {metric.base && (
                                    <span className="ml-2 rounded-full bg-emerald-100 px-2 py-1 text-[11px] text-emerald-800">
                                      Client baseline
                                    </span>
                                  )}
                                </b>
                                <p className="text-sm text-slate-500">
                                  <code>{metric.key}</code>
                                  {metric.unit && ` · ${metric.unit}`}
                                </p>
                              </div>
                              {!metric.base && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${metric.name}`}
                                  onClick={() => setMetrics((items) => items.filter((_, i) => i !== index))}
                                  className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 size={17} />
                                </button>
                              )}
                            </div>
                            {group.kind === "input" ? (
                              <p className="mt-2 text-sm font-semibold text-emerald-800">Client enters · Manual baseline input</p>
                            ) : (
                              <>
                                <label className="field-label mt-3 block">
                                  Entry mode
                                  <select
                                    value={metric.mode}
                                    onChange={(event) => updateMetric(index, { mode: event.target.value as MetricParameter["mode"] })}
                                    className="field-input mt-1"
                                  >
                                    <option value="computed">Auto-Computed</option>
                                    <option value="manual">Manual Entry by Metrics Team</option>
                                  </select>
                                </label>
                                {metric.mode === "computed" && (
                                  <label className="field-label mt-3 block">
                                    Formula
                                    <input
                                      value={metric.formula}
                                      onChange={(event) => updateMetric(index, { formula: event.target.value })}
                                      className="field-input mt-1"
                                      placeholder={metric.key === "bmi" ? "weight_kg / ((height_cm / 100) ^ 2)" : "Use height_cm and weight_kg"}
                                    />
                                    <span className="mt-1 block text-xs font-normal text-slate-500">
                                      Use parameter keys such as height_cm and weight_kg.
                                    </span>
                                  </label>
                                )}
                                {metric.mode === "manual" && (
                                  <p className="mt-2 text-sm font-semibold text-emerald-800">Metrics Team enters this derived output</p>
                                )}
                              </>
                            )}
                          </article>
                        )
                    )}
                  </div>
                  {group.kind === "derived" && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                      <label className="field-label">
                        Parameter name
                        <input
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          className="field-input"
                          placeholder="e.g. Body fat percentage"
                        />
                      </label>
                      <label className="field-label">
                        Unit
                        <input value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} className="field-input" placeholder="e.g. %" />
                      </label>
                      <button type="button" onClick={() => addMetric("derived")} className="primary-button self-end">
                        <Plus size={17} /> Add output
                      </button>
                    </div>
                  )}
                  {group.kind === "input" && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                      <label className="field-label">
                        Additional client input
                        <input
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          className="field-input"
                          placeholder="e.g. Waist circumference"
                        />
                      </label>
                      <label className="field-label">
                        Unit
                        <input value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} className="field-input" placeholder="e.g. cm" />
                      </label>
                      <button type="button" onClick={() => addMetric("input")} className="primary-button self-end">
                        <Plus size={17} /> Add input
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>

            {error && (
              <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
                {error}
              </p>
            )}

            <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
              <p className="text-sm text-slate-600">
                Already registered?{" "}
                <Link to="/login" className="font-bold text-[#15803D]">
                  Sign in
                </Link>
              </p>
              <button disabled={busy} className="primary-button min-w-56">
                {busy ? "Submitting application…" : "Submit organization application"}
              </button>
            </div>
          </form>
        )}
      </div>
    </NavigationShell>
  );
}
