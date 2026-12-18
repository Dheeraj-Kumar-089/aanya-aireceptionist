import { useCallback, useEffect, useState } from "react";
import { Heart, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type OrganizationQuote = { quote_title: string; quote_text: string; author: string | null; updated_at: string };

export function OrganizationDailyQuoteBanner({ organizationId }: { organizationId: string | null }) {
  const [quote, setQuote] = useState<OrganizationQuote | null>(null);
  const [loading, setLoading] = useState(true);

  const loadQuote = useCallback(async () => {
    setLoading(true);
    setQuote(null);
    if (!organizationId) { setLoading(false); return; }
    const { data, error } = await supabase
      .from("organization_quotes")
      .select("quote_title,quote_text,author,updated_at")
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!error) setQuote(data as OrganizationQuote | null);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => { void loadQuote(); }, [loadQuote]);

  useEffect(() => {
    if (!organizationId) return;
    const channel = supabase.channel(`organization-quote-${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "organization_quotes", filter: `organization_id=eq.${organizationId}` }, () => { void loadQuote(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, loadQuote]);

  if (loading || !quote) return null;
  const displayDate = new Intl.DateTimeFormat(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(new Date(quote.updated_at));

  return <section aria-label="Organization daily quote" data-testid="organization-daily-quote" className="overflow-hidden rounded-2xl border border-amber-200 bg-[#FEF9E7] shadow-sm">
    <div className="flex items-center gap-3 px-4 py-3 sm:px-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-200 text-amber-900"><Heart size={20} /></span><div><p className="text-sm font-bold uppercase tracking-wider text-amber-900">Daily quote from your organization</p><h2 className="text-xl font-extrabold text-slate-950 sm:text-2xl">{quote.quote_title}</h2></div></div>
    <article className="p-4 pt-1 sm:px-5 sm:pb-5">
      <div className="rounded-xl border border-amber-100 bg-white p-4 text-center shadow-sm sm:p-5">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-sm font-bold text-amber-900"><Sparkles size={15} />Organization inspiration</span>
        <p className="mx-auto mt-3 max-w-3xl whitespace-pre-wrap text-lg font-medium italic leading-relaxed text-slate-900 sm:text-xl">“{quote.quote_text}”</p>
        {quote.author && <p className="mt-3 text-sm font-bold text-amber-900">— {quote.author}</p>}
        <time dateTime={quote.updated_at} className="mt-3 block text-sm font-semibold text-slate-600">{displayDate}</time>
      </div>
    </article>
  </section>;
}
