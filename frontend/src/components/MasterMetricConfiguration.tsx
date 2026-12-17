import { useEffect, useState } from "react";
import { Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { deduplicateMetrics, hasDuplicateMetricName } from "@/components/metricParameters";

type Parameter = { key: string; name: string; unit?: string; mode: "manual" | "computed"; formula?: string | null; assigned_role?: string | null; kind?: "input" | "derived"; base?: boolean };
const isBaseInput = (parameter: Parameter) => parameter.key === "height_cm" || parameter.key === "weight_kg";
const parameterKind = (parameter: Parameter) => parameter.kind ?? (parameter.mode === "computed" || parameter.assigned_role === "Metrics Team" ? "derived" : "input");

export function MasterMetricConfiguration({ organizationId, canEdit }: { organizationId: string; canEdit: boolean }) {
  const [parameters, setParameters] = useState<Parameter[]>([]);
  const [newInputName, setNewInputName] = useState("");
  const [newInputUnit, setNewInputUnit] = useState("");
  const [newOutputName, setNewOutputName] = useState("");
  const [newOutputUnit, setNewOutputUnit] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editUnit, setEditUnit] = useState("");

  useEffect(() => {
    if (!organizationId) return;
    supabase.from("organization_metric_configs").select("parameters").eq("organization_id", organizationId).single().then(({ data, error: loadError }) => {
      if (loadError) setError(loadError.message);
      else setParameters(deduplicateMetrics((data?.parameters || []) as Parameter[]));
    });
  }, [organizationId]);

  const persist = async (next: Parameter[]): Promise<boolean> => {
    const clean = deduplicateMetrics(next);
    const { error: saveError } = await supabase.from("organization_metric_configs").update({ parameters: clean }).eq("organization_id", organizationId);
    if (saveError) { setError(saveError.message); setNotice(""); return false; }
    setParameters(clean);
    setError("");
    setNotice("Metric definitions saved.");
    return true;
  };

  const update = async (key: string, patch: Partial<Parameter>): Promise<boolean> => {
    const next = parameters.map(parameter => {
      if (parameter.key !== key) return parameter;
      const kind = parameterKind(parameter);
      const updated = { ...parameter, ...patch, kind };
      if (isBaseInput(parameter)) return updated;
      if (kind === "input") return { ...updated, mode: "manual" as const, assigned_role: "Client" };
      return { ...updated, assigned_role: updated.mode === "manual" ? "Metrics Team" : null };
    });
    return persist(next);
  };

  const add = async (kind: "input" | "derived") => {
    const title = (kind === "input" ? newInputName : newOutputName).trim();
    const metricUnit = kind === "input" ? newInputUnit.trim() : newOutputUnit.trim();
    if (!title) return;
    const key = title.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `metric_${Date.now()}`;
    if (["height_cm", "weight_kg"].includes(key) || parameters.some(parameter => parameter.key === key) || hasDuplicateMetricName(parameters, title)) {
      setError("A metric with this name already exists. Use a unique parameter name other than the reserved height and weight inputs.");
      return;
    }
    await persist([...parameters, { key, name: title, unit: metricUnit, kind, mode: "manual", assigned_role: kind === "input" ? "Client" : "Metrics Team", base: false }]);
    if (kind === "input") { setNewInputName(""); setNewInputUnit(""); }
    else { setNewOutputName(""); setNewOutputUnit(""); }
  };

  const beginEdit = (parameter: Parameter) => {
    setEditingKey(parameter.key);
    setEditName(parameter.name);
    setEditUnit(parameter.unit ?? "");
  };

  const saveEdit = async (parameter: Parameter) => {
    const name = editName.trim();
    if (!name) return;
    if (hasDuplicateMetricName(parameters.filter(item => item.key !== parameter.key), name)) {
      setError("A metric with this name already exists.");
      return;
    }
    if (await update(parameter.key, { name, unit: editUnit.trim() })) {
      setEditingKey(null);
      toast.success("Metric updated");
    }
  };

  const remove = async (key: string) => persist(parameters.filter(parameter => parameter.key !== key || parameter.base || isBaseInput(parameter)));
  if (!canEdit) return null;

  const baseInputs = parameters.filter(parameter => isBaseInput(parameter) || parameterKind(parameter) === "input");
  const derived = parameters.filter(parameter => !isBaseInput(parameter) && parameterKind(parameter) === "derived");

  const ParameterRow = ({ parameter }: { parameter: Parameter }) => {
    const fixed = isBaseInput(parameter);
    const kind = parameterKind(parameter);
    const isEditing = editingKey === parameter.key;
    return <article className="rounded-xl bg-white p-3">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1">
        {isEditing ? <div className="grid gap-2 sm:grid-cols-[1fr_120px]"><label className="field-label">Metric name<input className="field-input mt-1" value={editName} onChange={event => setEditName(event.target.value)} /></label><label className="field-label">Unit<input className="field-input mt-1" value={editUnit} onChange={event => setEditUnit(event.target.value)} /></label></div> : <><b className="text-slate-800">{parameter.name}{fixed && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-1 text-[11px] text-emerald-800">Client baseline</span>}</b><p className="text-xs text-slate-500">{parameter.key}{parameter.unit ? ` · ${parameter.unit}` : ""}</p></>}
      </div><div className="flex shrink-0 items-center gap-1">{!isEditing && <button type="button" aria-label={`Edit ${parameter.name}`} onClick={() => beginEdit(parameter)} className="rounded-lg p-2 text-slate-600 hover:bg-emerald-50 hover:text-emerald-800"><Pencil size={16}/></button>}{!parameter.base && !fixed && <button type="button" aria-label={`Remove ${parameter.name}`} onClick={() => void remove(parameter.key)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={16}/></button>}</div></div>
      {isEditing ? <div className="mt-3 flex gap-2"><button type="button" onClick={() => void saveEdit(parameter)} className="primary-button px-4 py-2">Save</button><button type="button" onClick={() => setEditingKey(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancel</button></div> : fixed ? <p className="mt-2 text-sm font-semibold text-emerald-800">Client-entered baseline · always manual</p> : kind === "derived" ? <>
        <label className="field-label mt-3 block">Entry mode<select className="field-input mt-1" value={parameter.mode} onChange={event => void update(parameter.key, { mode: event.target.value as Parameter["mode"] })}><option value="computed">Auto-computed</option><option value="manual">Manual entry by Metrics Team</option></select></label>
        {parameter.mode === "computed" && <label className="field-label mt-3 block">Formula<input className="field-input mt-1" aria-label={`${parameter.name} formula`} value={parameter.formula || ""} onChange={event => setParameters(items => items.map(item => item.key === parameter.key ? { ...item, formula: event.target.value } : item))} onBlur={event => void update(parameter.key, { formula: event.target.value })} placeholder={parameter.key === "bmi" ? "weight_kg / ((height_cm / 100) ^ 2)" : "Use height_cm and weight_kg in the formula"}/><span className="mt-1 block text-xs font-normal text-slate-500">Use parameter keys such as height_cm and weight_kg. Example BMI: weight_kg / ((height_cm / 100) ^ 2).</span></label>}
      </> : <p className="mt-2 text-sm font-semibold text-emerald-800">Client-entered source input</p>}
    </article>;
  };

  return <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><Settings2 size={19}/></span><div><h2 className="section-title">Master metric definitions</h2><p className="mt-1 text-sm text-slate-500">Height and weight stay client-entered baselines. Configure each derived output for automatic calculation or Metrics Team entry.</p></div></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
      <div className="rounded-2xl bg-[#f6faf7] p-4">
        <h3 className="font-bold text-slate-900">Client baseline &amp; source inputs</h3>
        <p className="mt-1 text-sm text-slate-500">Raw measurements are supplied by clients from their dashboard.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_90px_auto]">
          <input className="field-input" placeholder="e.g. waist measurement" value={newInputName} onChange={event => setNewInputName(event.target.value)} />
          <input className="field-input" placeholder="Unit" value={newInputUnit} onChange={event => setNewInputUnit(event.target.value)} />
          <button type="button" onClick={() => void add("input")} className="primary-button"><Plus size={15}/> Add input</button>
        </div>
        <div className="mt-3 space-y-2">{baseInputs.map(parameter => <ParameterRow key={parameter.key} parameter={parameter}/>)}{!baseInputs.length && <p className="text-sm text-slate-500">No client inputs configured.</p>}</div>
      </div>
      <div className="rounded-2xl bg-[#f6faf7] p-4">
        <h3 className="font-bold text-slate-900">Derived &amp; calculated outputs</h3>
        <p className="mt-1 text-sm text-slate-500">Choose auto-computation from submitted inputs or manual Metrics Team entry.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_90px_auto]">
          <input className="field-input" placeholder="e.g. Body fat percentage" value={newOutputName} onChange={event => setNewOutputName(event.target.value)} />
          <input className="field-input" placeholder="Unit" value={newOutputUnit} onChange={event => setNewOutputUnit(event.target.value)} />
          <button type="button" onClick={() => void add("derived")} className="primary-button"><Plus size={15}/> Add output</button>
        </div>
        <div className="mt-3 space-y-2">{derived.map(parameter => <ParameterRow key={parameter.key} parameter={parameter}/>)}{!derived.length && <p className="text-sm text-slate-500">No derived outputs configured.</p>}</div>
      </div>
    </div>
  </section>;
}
