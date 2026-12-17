import { useState } from "react";
import { Activity, Scale, ShieldCheck } from "lucide-react";

const ranges = [
  ["Muscle (Male)", "35% Above"],
  ["Muscle (Female)", "25% Above"],
  ["Body Fat (Male)", "10% to 20%"],
  ["Body Fat (Female)", "22% to 29%"],
  ["Body Age", "Match or below actual age"],
  ["BMI", "18.5 to 22.9"],
  ["R:M (Resting Metabolism)", "Varies by age, gender & muscle mass"],
  ["VFA (Visceral Fat Area)", "1 to 9"],
];

const weightCharts = {
  Women: [
    ["142 cm (4'8\")", "46"], ["145 cm (4'9\")", "47"], ["147 cm (4'10\")", "49"], ["150 cm (4'11\")", "50"],
    ["152 cm (5'0\")", "51"], ["155 cm (5'1\")", "53"], ["158 cm (5'2\")", "54"], ["160 cm (5'3\")", "56"],
    ["163 cm (5'4\")", "58"], ["165 cm (5'5\")", "60"], ["168 cm (5'6\")", "62"], ["170 cm (5'7\")", "64"],
  ],
  Men: [
    ["155 cm (5'1\")", "56"], ["158 cm (5'2\")", "58"], ["160 cm (5'3\")", "59"], ["163 cm (5'4\")", "60"],
    ["165 cm (5'5\")", "62"], ["168 cm (5'6\")", "64"], ["170 cm (5'7\")", "66"], ["173 cm (5'8\")", "68"],
    ["175 cm (5'9\")", "69"], ["178 cm (5'10\")", "72"], ["180 cm (5'11\")", "74"], ["183 cm (6'0\")", "76"],
  ],
};

const bmiTiers = [
  { range: "Below 18", title: "Malnutrition", details: "Anorexia, osteoporosis, muscle-mass breakdown, digestive problems, anemia, weakness and chronic fatigue.", style: "border-amber-200 bg-amber-50 text-amber-950", badge: "bg-amber-200 text-amber-950", test: (bmi: number) => bmi < 18 },
  { range: "18.5 – 22.9", title: "Normal (Healthy)", details: "Normal menstruation, stress resilience, good energy, vitality and resistance to illness.", style: "border-emerald-300 bg-emerald-50 text-emerald-950", badge: "bg-emerald-200 text-emerald-950", test: (bmi: number) => bmi >= 18.5 && bmi <= 22.9 },
  { range: "23 – 25.9", title: "Overweight", details: "Fatigue, digestive or circulation problems, varicose veins and related concerns.", style: "border-amber-200 bg-amber-50 text-amber-950", badge: "bg-amber-200 text-amber-950", test: (bmi: number) => bmi >= 23 && bmi <= 25.9 },
  { range: "26 – 29.9", title: "Obesity Grade 1", details: "Higher risk of diabetes, hypertension, cardiovascular disease, stroke and knee or spine arthritis.", style: "border-rose-200 bg-rose-50 text-rose-950", badge: "bg-rose-200 text-rose-950", test: (bmi: number) => bmi >= 26 && bmi <= 29.9 },
  { range: "30 – 35", title: "Obesity Grade 2", details: "Higher risk of diabetes, cancer, angina, heart attacks and strokes.", style: "border-rose-200 bg-rose-50 text-rose-950", badge: "bg-rose-200 text-rose-950", test: (bmi: number) => bmi >= 30 && bmi <= 35 },
  { range: "Over 35", title: "Obesity Grade 3", details: "Very high risk of diabetes, cancer, heart disease and premature death.", style: "border-rose-200 bg-rose-50 text-rose-950", badge: "bg-rose-200 text-rose-950", test: (bmi: number) => bmi > 35 },
];

type GuideTab = "ranges" | "weight" | "bmi";

export function WellnessReferenceGuide({ currentBmi }: { currentBmi: number | null }) {
  const [activeTab, setActiveTab] = useState<GuideTab>("ranges");
  const [weightGender, setWeightGender] = useState<keyof typeof weightCharts>("Women");
  const tabs: { id: GuideTab; label: string; icon: typeof Activity }[] = [
    { id: "ranges", label: "Normal Ranges", icon: Activity },
    { id: "weight", label: "Ideal Weight", icon: Scale },
    { id: "bmi", label: "BMI Risks", icon: ShieldCheck },
  ];

  return <aside className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm" aria-labelledby="wellness-guide-title">
    <div className="mb-4">
      <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700">Wellness reference guide</p>
      <h2 id="wellness-guide-title" className="mt-1 text-xl font-extrabold text-slate-900">Health &amp; body composition</h2>
    </div>
    <div role="tablist" aria-label="Wellness reference sections" className="flex flex-wrap gap-2">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} id={`guide-tab-${id}`} type="button" role="tab" aria-selected={activeTab === id} aria-controls={`guide-panel-${id}`} onClick={() => setActiveTab(id)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition-colors ${activeTab === id ? "border-emerald-700 bg-emerald-700 text-white" : "border-emerald-100 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"}`}><Icon size={14} />{label}</button>)}
    </div>

    {activeTab === "ranges" && <div id="guide-panel-ranges" role="tabpanel" aria-labelledby="guide-tab-ranges" className="mt-4 space-y-2">
      {ranges.map(([name, value]) => <div key={name} className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5"><span className="text-sm font-semibold leading-snug text-slate-900">{name}</span><span className="max-w-[58%] rounded-full bg-emerald-100 px-2.5 py-1 text-right text-xs font-bold leading-snug text-emerald-900">{value}</span></div>)}
    </div>}

    {activeTab === "weight" && <div id="guide-panel-weight" role="tabpanel" aria-labelledby="guide-tab-weight" className="mt-4">
      <p className="text-sm text-slate-600">Average adult reference weights by height.</p>
      <div className="mt-3 flex rounded-full bg-slate-100 p-1" aria-label="Select weight chart">
        {(["Women", "Men"] as const).map(gender => <button type="button" key={gender} aria-pressed={weightGender === gender} onClick={() => setWeightGender(gender)} className={`flex-1 rounded-full px-3 py-2 text-sm font-bold transition-colors ${weightGender === gender ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{gender}</button>)}
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
        <table className="w-full text-left text-sm"><thead className="bg-emerald-50 text-slate-800"><tr><th className="px-3 py-2.5 font-bold">Height (cm / ft-in)</th><th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Average (kg)</th></tr></thead><tbody>{weightCharts[weightGender].map(([height, weight]) => <tr key={height} className="border-t border-slate-100"><td className="px-3 py-2 font-medium text-slate-800">{height}</td><td className="px-3 py-2 text-right font-semibold text-slate-900">{weight} kg</td></tr>)}</tbody></table>
      </div>
    </div>}

    {activeTab === "bmi" && <div id="guide-panel-bmi" role="tabpanel" aria-labelledby="guide-tab-bmi" className="mt-4 space-y-2.5">
      <p className="text-sm leading-relaxed text-slate-700">BMI is one general indicator, not a diagnosis. Discuss concerns with a qualified health professional.</p>
      {bmiTiers.map(tier => {
        const isCurrent = currentBmi !== null && tier.test(currentBmi);
        return <article key={tier.title} className={`rounded-xl border p-3 ${tier.style} ${isCurrent ? "ring-2 ring-emerald-600 ring-offset-1" : ""}`}>
          <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${tier.badge}`}>{tier.range}</span><h3 className="text-sm font-extrabold">{tier.title}</h3>{isCurrent && <span className="ml-auto rounded-full bg-white/90 px-2 py-1 text-[11px] font-extrabold text-emerald-900">Your Current Range</span>}</div>
          <p className="mt-2 text-sm leading-relaxed">{tier.details}</p>
        </article>;
      })}
    </div>}
  </aside>;
}
