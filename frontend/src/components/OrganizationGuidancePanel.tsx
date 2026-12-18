import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ClientGoalRangeEditor } from "@/components/ClientGoalRangeEditor";
import { supabase } from "@/integrations/supabase/client";

type Client = { id: string; full_name: string; height_cm: number | null; starting_weight_kg: number | null };
type Props = { organizationId: string; client: Client; onClose: () => void; canEditMetricValues: boolean };

export function OrganizationGuidancePanel({ organizationId, client, onClose, canEditMetricValues }: Props) {
  const [instruction, setInstruction] = useState("");
  const [savedGuidance, setSavedGuidance] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let active = true;
    void supabase.from("profiles").select("instructor_instructions").eq("id", client.id).single().then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) { setError(loadError.message); return; }
      const guidance = data?.instructor_instructions ?? "";
      setInstruction(guidance);
      setSavedGuidance(guidance);
    });
    return () => { active = false; };
  }, [client.id]);

  const saveGuidance = async (value: string) => {
    setBusy(true); setError(""); setNotice("");
    const guidance = value.trim();
    const { error: saveError } = await supabase.from("profiles").update({ instructor_instructions: guidance || null }).eq("id", client.id);
    setBusy(false);
    if (saveError) { setError(saveError.message); return false; }
    setInstruction(guidance);
    setSavedGuidance(guidance);
    setNotice(`Guidance saved for ${client.full_name}.`);
    toast.success("Client guidance saved.");
    return true;
  };

  const submitGuidance = async (event: FormEvent) => {
    event.preventDefault();
    await saveGuidance(instruction);
  };

  const insertBuyTag = () => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? instruction.length;
    const end = textarea?.selectionEnd ?? start;
    const before = instruction.slice(0, start);
    const spacer = before && !/\s$/.test(before) ? " " : "";
    const next = `${before}${spacer}[buy]${instruction.slice(end)}`;
    setInstruction(next);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(start + spacer.length + 5, start + spacer.length + 5);
    });
  };

  const editLine = (index: number) => {
    const lines = savedGuidance.split(/\r?\n/);
    const start = lines.slice(0, index).reduce((total, line) => total + line.length + 1, 0);
    setInstruction(savedGuidance);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(start, start + (lines[index]?.length ?? 0));
    });
  };

  const deleteLine = async (index: number) => {
    const lines = savedGuidance.split(/\r?\n/);
    lines.splice(index, 1);
    await saveGuidance(lines.join("\n"));
  };

  const savedLines = savedGuidance.split(/\r?\n/).map((line, index) => ({ line, index })).filter(item => item.line.trim());

  return <section className="scroll-mt-24 rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
    <div className="flex items-start justify-between gap-4">
      <div><p className="text-sm font-bold uppercase tracking-wider text-emerald-900">Care workflow · selected client</p><h2 className="mt-1 text-2xl font-extrabold text-slate-950">{client.full_name}</h2><p className="mt-1 text-base font-medium text-slate-700">Height: {client.height_cm ? `${client.height_cm} cm` : "Not provided"} · Weight: {client.starting_weight_kg ? `${client.starting_weight_kg} kg` : "Not provided"}</p></div>
      <button type="button" onClick={onClose} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" aria-label="Close client guidance">Close <X size={16}/></button>
    </div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-900">{error}</p>}
    {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{notice}</p>}
    <div className="mt-5 grid grid-cols-1 items-start gap-5 md:grid-cols-2">
      <div className="min-w-0 rounded-2xl border border-emerald-100 bg-[#f6faf7] p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-2xl font-extrabold text-slate-950"><MessageCircle size={22} className="text-emerald-700"/>Client Guidance &amp; Recommendations</h3>
        <p className="mt-2 text-base leading-7 text-slate-800">Write one personalized instruction per line. Add <strong>[buy]</strong> at the end of any purchasable recommendation.</p>
        <form onSubmit={submitGuidance}>
          <label htmlFor="client-guidance" className="sr-only">Client Guidance &amp; Recommendations</label>
          <textarea ref={textareaRef} id="client-guidance" rows={8} className="field-input mt-4 min-h-48 resize-y text-lg leading-relaxed" value={instruction} onChange={event => setInstruction(event.target.value)} placeholder={'Drink water throughout the day\nTake 1 scoop Whey Protein [buy]'} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={insertBuyTag} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-bold text-emerald-900 hover:bg-emerald-50"><Plus size={16}/>Insert [buy]</button><button disabled={busy} className="primary-button text-base">{busy ? "Saving…" : "Save Guidance"}</button></div>
        </form>
        <div className="mt-5 border-t border-emerald-100 pt-4"><h4 className="font-extrabold text-slate-950">Saved guidance items</h4>{savedLines.length ? <ul className="mt-3 space-y-2">{savedLines.map(({ line, index }) => <li key={`${index}-${line}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3"><span className="whitespace-pre-wrap text-sm font-medium text-slate-800">{line}</span><span className="flex shrink-0 items-center gap-1"><button type="button" onClick={() => editLine(index)} aria-label={`Edit guidance: ${line}`} className="grid h-9 w-9 place-items-center rounded-lg text-emerald-800 hover:bg-emerald-50"><Pencil size={16}/></button><button type="button" disabled={busy} onClick={() => void deleteLine(index)} aria-label={`Delete guidance: ${line}`} className="grid h-9 w-9 place-items-center rounded-lg text-rose-800 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={16}/></button></span></li>)}</ul> : <p className="mt-2 rounded-xl bg-white p-3 text-sm text-slate-600">No saved guidance yet.</p>}</div>
      </div>
      <div className="min-w-0"><ClientGoalRangeEditor organizationId={organizationId} clientId={client.id} canEdit={canEditMetricValues}/></div>
    </div>
  </section>;
}
