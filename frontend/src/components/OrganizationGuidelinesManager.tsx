import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Guideline = { id: string; organization_id: string; content: string | null; created_at: string };

export function OrganizationGuidelinesManager({ organizationId }: { organizationId: string }) {
  const [guidelines, setGuidelines] = useState<Guideline[]>([]);
  const [newContent, setNewContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from("organization_guidelines")
      .select("id,organization_id,content,created_at")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: true });
    if (loadError) setError(loadError.message);
    else setGuidelines((data ?? []) as Guideline[]);
  }, [organizationId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!organizationId) return;
    const channel = supabase.channel(`org-guidelines-${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "organization_guidelines", filter: `organization_id=eq.${organizationId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, load]);

  const addGuideline = async () => {
    if (!newContent.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("organization_guidelines").insert({ organization_id: organizationId, title: newContent.trim(), content: newContent.trim() });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else { setNewContent(""); setNotice("Guideline published to clients."); void load(); }
  };

  const saveEdit = async () => {
    if (!editingId || !editingContent.trim()) return;
    setBusy(true);
    setError("");
    const { error: saveError } = await supabase.from("organization_guidelines").update({ content: editingContent.trim() }).eq("id", editingId);
    setBusy(false);
    if (saveError) setError(saveError.message);
    else { setEditingId(null); setEditingContent(""); setNotice("Guideline updated."); void load(); }
  };

  const removeGuideline = async (id: string) => {
    setError("");
    const { error: deleteError } = await supabase.from("organization_guidelines").delete().eq("id", id);
    if (deleteError) setError(deleteError.message);
    else { setNotice("Guideline removed."); void load(); }
  };

  const clearAll = async () => {
    if (!window.confirm("Clear all guidelines for this organization?")) return;
    setError("");
    const { error: deleteError } = await supabase.from("organization_guidelines").delete().eq("organization_id", organizationId);
    if (deleteError) setError(deleteError.message);
    else { setNotice("All guidelines cleared."); void load(); }
  };

  return <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-sm font-bold uppercase tracking-wider text-emerald-900">Instructor&apos;s Guideline</p>
        <h2 className="section-title mt-1">Organization guidelines</h2>
        <p className="mt-1 text-base text-slate-700">Publish, edit, or remove the guidelines every client sees on their dashboard. Add a <code className="rounded bg-slate-100 px-1">[buy]</code> tag to a line to show a purchase button.</p>
      </div>
      {guidelines.length > 0 && <button type="button" onClick={clearAll} className="rounded-xl bg-rose-50 px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100">Clear All</button>}
    </div>

    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

    <div className="mt-5 space-y-3">
      {guidelines.length ? guidelines.map((guideline, index) => <article key={guideline.id} className="rounded-xl border border-emerald-100 bg-white p-4">
        {editingId === guideline.id ? <div className="space-y-2">
          <textarea rows={3} className="field-input" value={editingContent} onChange={event => setEditingContent(event.target.value)} />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={saveEdit} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-emerald-700">Save</button>
            <button type="button" onClick={() => { setEditingId(null); setEditingContent(""); }} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-200">Cancel</button>
          </div>
        </div> : <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-xs font-bold text-white">{index + 1}</span>
            <p className="whitespace-pre-wrap text-base font-medium leading-relaxed text-slate-900">{guideline.content}</p>
          </div>
          <div className="flex shrink-0 gap-1">
            <button type="button" aria-label="Edit guideline" onClick={() => { setEditingId(guideline.id); setEditingContent(guideline.content ?? ""); }} className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50"><Pencil size={16} /></button>
            <button type="button" aria-label="Delete guideline" onClick={() => removeGuideline(guideline.id)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={16} /></button>
          </div>
        </div>}
      </article>) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No guidelines yet. Add the first one below.</p>}
    </div>

    <div className="mt-5 space-y-2 border-t border-slate-100 pt-5">
      <label className="field-label" htmlFor="new-guideline">New guideline</label>
      <textarea id="new-guideline" rows={3} className="field-input" placeholder="e.g. Drink 3 L water daily" value={newContent} onChange={event => setNewContent(event.target.value)} />
      <button type="button" disabled={busy || !newContent.trim()} onClick={addGuideline} className="primary-button"><Plus size={16} /> Add Guideline</button>
    </div>
  </section>;
}
