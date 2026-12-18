import { Fragment, type ReactNode, type Ref } from "react";
import type { MetricParameter } from "@/components/ConfiguredCheckupForm";

type MetricReading = { value: number | string; updated_at?: string };
type ClientMetric = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  height_cm: number | null;
  starting_weight_kg: number | null;
  metric_values: Record<string, MetricReading>;
  latest_updated_at?: string;
};
type AttendanceStatus = "present" | "absent";
export type AttendanceEntry = { client_id: string; attendance_date: string; status: string };

type Props = {
  clients: ClientMetric[];
  parameters: MetricParameter[];
  selectedClientId?: string;
  onSendGuidance?: (clientId: string) => void;
  expandedPanel?: ReactNode;
  guidanceRef?: Ref<HTMLDivElement>;
  attendanceDate: string;
  attendanceEntries: AttendanceEntry[];
  dailyFeeRate: number;
  onAttendanceDateChange: (date: string) => void;
  onMarkAttendance: (clientId: string, status: AttendanceStatus) => void;
};

const normalizeKey = (key: string) => key.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
const formatMoney = (amount: number) => amount.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

function formatValue(value: number | string) {
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : Number(value.toFixed(1)).toString();
  const numeric = Number(value);
  return value.trim() !== "" && Number.isFinite(numeric) ? Number(numeric.toFixed(1)).toString() : value;
}

function formatDate(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function paymentReminderHref(client: ClientMetric, monthDue: number, yearDue: number, year: number) {
  const message = `Hi ${client.full_name}, your attendance dues are ${formatMoney(monthDue)} for this month and ${formatMoney(yearDue)} year to date (${year}). Please contact your organization for payment details.`;
  const phone = (client.phone ?? "").replace(/\D/g, "");
  if (phone) {
    const waNumber = phone.length === 10 ? `91${phone}` : phone;
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  }
  return client.email ? `mailto:${client.email}?subject=${encodeURIComponent("Attendance dues")}&body=${encodeURIComponent(message)}` : null;
}

export function OrganizationClientOverview({
  clients,
  parameters,
  selectedClientId,
  onSendGuidance,
  expandedPanel,
  guidanceRef,
  attendanceDate,
  attendanceEntries,
  dailyFeeRate,
  onAttendanceDateChange,
  onMarkAttendance,
}: Props) {
  if (!clients.length) return null;
  const metricColumns = parameters.filter(parameter => normalizeKey(parameter.key) !== "targetweightkg");
  const now = new Date();
  const year = now.getFullYear();
  const monthPrefix = `${year}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const yearPrefix = `${year}-`;
  const today = now.toISOString().slice(0, 10);
  const yearStart = `${year}-01-01`;
  const currencyYear = year;

  return (
    <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
      <div>
        <p className="text-sm font-bold uppercase tracking-wider text-emerald-900">Organization overview</p>
        <h2 className="section-title mt-1">Client physical metrics</h2>
        <p className="mt-1 text-base text-slate-700">Latest recorded values for every configured measurement. Attendance fees are calculated from present days.</p>
      </div>
      <div className="mt-5 overflow-x-auto rounded-xl border border-emerald-100">
        <table className="w-full min-w-[1320px] border-collapse text-left text-base text-slate-900">
          <thead className="bg-emerald-50 text-slate-900">
            <tr>
              <th scope="col" className="sticky left-0 z-20 min-w-[220px] border-b border-emerald-100 bg-emerald-50 px-3 py-3.5 font-bold">Client</th>
              {metricColumns.map(parameter => <th scope="col" key={parameter.key} className="min-w-[110px] border-b border-emerald-100 px-3 py-3.5 font-bold">{parameter.name}{parameter.unit ? <span className="ml-1 text-sm font-semibold text-slate-600">({parameter.unit})</span> : null}</th>)}
              <th scope="col" className="min-w-[330px] border-b border-emerald-100 px-3 py-3.5 font-bold">Attendance &amp; Dues</th>
              <th scope="col" className="sticky right-0 z-20 min-w-[165px] border-b border-emerald-100 bg-emerald-50 px-3 py-3.5 text-right font-bold">Action</th>
            </tr>
          </thead>
          <tbody>
            {clients.map(client => {
              const isSelected = selectedClientId === client.id;
              const values = Object.fromEntries(Object.entries(client.metric_values ?? {}).map(([key, reading]) => [normalizeKey(key), reading]));
              const updatedDate = formatDate(client.latest_updated_at);
              const clientAttendance = attendanceEntries.filter(entry => entry.client_id === client.id && entry.status === "present");
              const monthPresent = clientAttendance.filter(entry => entry.attendance_date.startsWith(monthPrefix)).length;
              const yearPresent = clientAttendance.filter(entry => entry.attendance_date.startsWith(yearPrefix)).length;
              const monthDue = monthPresent * dailyFeeRate;
              const yearDue = yearPresent * dailyFeeRate;
              const selectedStatus = attendanceEntries.find(entry => entry.client_id === client.id && entry.attendance_date === attendanceDate)?.status;
              const reminderHref = paymentReminderHref(client, monthDue, yearDue, currencyYear);
              return (
                <Fragment key={client.id}>
                  <tr className={`border-t border-slate-100 transition-colors ${isSelected ? "bg-emerald-50 ring-1 ring-inset ring-emerald-300" : ""}`}>
                    <th scope="row" className={`sticky left-0 z-10 min-w-[220px] border-b border-slate-100 px-3 py-3.5 text-left text-base font-bold text-slate-900 ${isSelected ? "bg-emerald-50" : "bg-white"}`}>
                      <span className="block">{client.full_name}</span>
                      {client.phone && <span className="mt-1 block text-sm font-medium text-slate-700">{client.phone}</span>}
                      {client.email && <span className="block break-all text-sm font-medium text-slate-600">{client.email}</span>}
                      {updatedDate && <span className="mt-1 block text-xs font-medium text-slate-600">Last updated: {updatedDate}</span>}
                    </th>
                    {metricColumns.map(parameter => {
                      const reading = values[normalizeKey(parameter.key)];
                      return <td key={parameter.key} className="border-b border-slate-100 px-3 py-3.5 text-base font-bold text-slate-900">{reading ? <>{formatValue(reading.value)}{parameter.unit ? <span className="ml-1 text-sm font-medium text-slate-600">{parameter.unit}</span> : null}</> : "—"}</td>;
                    })}
                    <td className="border-b border-slate-100 px-3 py-3.5 align-top">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="sr-only" htmlFor={`attendance-date-${client.id}`}>Attendance date for {client.full_name}</label>
                          <input id={`attendance-date-${client.id}`} type="date" min={yearStart} max={today} value={attendanceDate} onChange={event => onAttendanceDateChange(event.target.value)} className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2 text-sm font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700" />
                          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${selectedStatus === "present" ? "bg-emerald-100 text-emerald-900" : selectedStatus === "absent" ? "bg-rose-100 text-rose-900" : "bg-slate-100 text-slate-700"}`}>{selectedStatus ? selectedStatus : "Not marked"}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" aria-label={`Mark ${client.full_name} present`} aria-pressed={selectedStatus === "present"} onClick={() => onMarkAttendance(client.id, "present")} className={`min-h-10 rounded-lg px-3 py-2 text-sm font-bold transition ${selectedStatus === "present" ? "bg-emerald-700 text-white" : "border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50"}`}>Present</button>
                          <button type="button" aria-label={`Mark ${client.full_name} absent`} aria-pressed={selectedStatus === "absent"} onClick={() => onMarkAttendance(client.id, "absent")} className={`min-h-10 rounded-lg px-3 py-2 text-sm font-bold transition ${selectedStatus === "absent" ? "bg-rose-700 text-white" : "border border-rose-200 bg-white text-rose-800 hover:bg-rose-50"}`}>Absent</button>
                        </div>
                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-emerald-50 p-3">
                          <div><p className="text-xs font-bold uppercase tracking-wide text-emerald-900">This month</p><p className="mt-1 text-sm font-semibold text-slate-800">{monthPresent} present</p><p className="text-base font-extrabold text-emerald-900">{formatMoney(monthDue)}</p></div>
                          <div><p className="text-xs font-bold uppercase tracking-wide text-emerald-900">Year to date</p><p className="mt-1 text-sm font-semibold text-slate-800">{yearPresent} present</p><p className="text-base font-extrabold text-emerald-900">{formatMoney(yearDue)}</p></div>
                        </div>
                        {reminderHref ? <a href={reminderHref} target={client.phone ? "_blank" : undefined} rel={client.phone ? "noopener noreferrer" : undefined} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-amber-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-amber-700">Send Pay Due</a> : <button type="button" disabled className="min-h-10 cursor-not-allowed rounded-lg bg-slate-200 px-3 py-2 text-sm font-bold text-slate-600">No contact available</button>}
                      </div>
                    </td>
                    <td className={`sticky right-0 z-10 border-b border-slate-100 px-3 py-3.5 text-right align-top ${isSelected ? "bg-emerald-50" : "bg-white"}`}>
                      <button type="button" onClick={() => onSendGuidance?.(client.id)} className="primary-button whitespace-nowrap">Send guidance</button>
                    </td>
                  </tr>
                  {isSelected && expandedPanel && <tr className="border-b border-emerald-100">
                    <td colSpan={metricColumns.length + 3} className="p-3 sm:p-5">
                      <div ref={guidanceRef} className="guidance-expand">
                        {expandedPanel}
                      </div>
                    </td>
                  </tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
