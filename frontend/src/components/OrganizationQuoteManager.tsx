import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Quote } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type OrganizationQuote = { quote_title: string; quote_text: string; updated_at: string };

export function OrganizationQuoteManager({ organizationId }: { organizationId: string }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadQuote = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from("organization_quotes")
      .select("quote_title,quote_text,updated_at")
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (loadError) setError(loadError.message);
    else if (data) {
      setTitle(data.quote_title);
      setText(data.quote_text);
    }
  }, [organizationId]);

  useEffect(() => { void loadQuote(); }, [loadQuote]);

  const saveQuote = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !text.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("organization_quotes").upsert({
      organization_id: organizationId,
      quote_title: title.trim(),
      quote_text: text.trim(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "organization_id" });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else setNotice("Daily quote updated for your organization.");
  };

  return <section className="max-w-3xl rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-7">
    <div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-900"><Quote size={21}/></span><div><p className="text-xs font-bold uppercase tracking-widest text-amber-800">Organization-wide inspiration</p><h2 className="mt-1 text-2xl font-extrabold text-slate-950">Manage daily quote</h2><p className="mt-1 text-sm leading-6 text-slate-600">Your organization’s active quote appears in the top banner on each client dashboard.</p></div></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900"><Check size={17}/>{notice}</p>}
    <form onSubmit={saveQuote} className="mt-5 space-y-4">
      <label className="field-label">Quote title<input required className="field-input mt-1" value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. We are together" /></label>
      <label className="field-label">Quote text<textarea required rows={5} className="field-input mt-1 resize-y" value={text} onChange={event => setText(event.target.value)} placeholder="Write an encouraging quote for your organization’s clients" /></label>
      <button type="submit" disabled={busy || !title.trim() || !text.trim()} className="primary-button">{busy ? "Saving…" : "Save daily quote"}</button>
    </form>
  </section>;
}
