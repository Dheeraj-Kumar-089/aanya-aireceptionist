import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";

type NotificationRow = {
  id: string;
  recipient_user_id: string;
  client_user_id: string | null;
  client_phone: string | null;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};
type NotificationItem = NotificationRow & { client_name: string | null };

export function OrganizationNotificationBell({ userId, organizationName, onSelectClient }: { userId: string; organizationName: string; onSelectClient: (clientId: string | null) => void }) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const unreadCount = useMemo(() => notifications.filter(item => !item.is_read).length, [notifications]);

  const addClientNames = useCallback(async (rows: NotificationRow[]) => {
    const ids = [...new Set(rows.flatMap(row => row.client_user_id ? [row.client_user_id] : []))];
    const { data } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
    const names = new Map((data ?? []).map(profile => [profile.id, profile.full_name]));
    return rows.map(row => ({ ...row, client_name: row.client_user_id ? names.get(row.client_user_id) ?? null : null }));
  }, []);

  const loadNotifications = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from("organization_notifications")
      .select("id,recipient_user_id,client_user_id,client_phone,title,message,is_read,created_at")
      .eq("recipient_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (loadError) {
      setError("Notifications could not be loaded.");
      return;
    }
    setError("");
    setNotifications(await addClientNames((data ?? []) as NotificationRow[]));
  }, [addClientNames, userId]);

  useEffect(() => {
    void loadNotifications();
    const channel = supabase.channel(`organization-notifications-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "organization_notifications", filter: `recipient_user_id=eq.${userId}` }, payload => {
        const row = payload.new as NotificationRow;
        void addClientNames([row]).then(([item]) => {
          setNotifications(current => [item, ...current.filter(existing => existing.id !== item.id)].slice(0, 20));
          toast.success(item.client_name ? `${item.client_name} joined your organization.` : item.message);
        });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [addClientNames, loadNotifications, userId]);

  const markRead = async (ids: string[]) => {
    if (!ids.length) return;
    const { error: updateError } = await supabase.from("organization_notifications").update({ is_read: true }).eq("recipient_user_id", userId).in("id", ids);
    if (updateError) {
      toast.error("Unable to update notification status.");
      return;
    }
    setNotifications(current => current.map(item => ids.includes(item.id) ? { ...item, is_read: true } : item));
  };

  const selectNotification = async (item: NotificationItem) => {
    if (!item.is_read) await markRead([item.id]);
    setOpen(false);
    onSelectClient(item.client_user_id);
  };

  const messageOnWhatsApp = (item: NotificationItem) => {
    const cleanPhone = (item.client_phone ?? "").replace(/\D/g, "");
    const waNumber = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const clientName = item.client_name || "there";
    const welcomeText = `Hi ${clientName}! Welcome to ${organizationName} on livelyLife. I'm your wellness coach—let's get you started with your first checkup and routine!`;
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(welcomeText)}`;
  };

  const markAllRead = async () => {
    await markRead(notifications.filter(item => !item.is_read).map(item => item.id));
  };

  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"} aria-haspopup="dialog" className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-900">
        <Bell size={21} aria-hidden="true" />
        {unreadCount > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-emerald-900 bg-rose-600 px-1 text-[11px] font-extrabold leading-none text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" sideOffset={10} className="w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-emerald-100 bg-white p-0 text-slate-900 shadow-xl">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div><h2 className="text-lg font-extrabold">Notifications</h2><p className="text-sm text-slate-600">{unreadCount ? `${unreadCount} unread` : "You’re all caught up"}</p></div>
        <button type="button" onClick={() => void markAllRead()} disabled={!unreadCount} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:text-slate-400"><CheckCheck size={16} /> Mark all as read</button>
      </div>
      <div className="max-h-[min(65dvh,28rem)] overflow-y-auto" aria-live="polite">
        {error && <p role="alert" className="m-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800">{error}</p>}
        {!error && notifications.length === 0 && <p className="px-5 py-8 text-center text-base text-slate-600">No notifications yet. New client joins will appear here.</p>}
        {notifications.map(item => <article key={item.id} className={`border-b border-slate-100 ${item.is_read ? "bg-white" : "bg-emerald-50/60"}`}>
          <button type="button" onClick={() => void selectNotification(item)} className="block w-full px-5 pt-4 text-left transition hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700">
            <span className="flex items-start gap-3"><span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.is_read ? "bg-transparent" : "bg-rose-600"}`} aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block text-xs font-bold uppercase tracking-wide text-emerald-800">{item.title}</span><span className="mt-1 block text-base leading-6 text-slate-900"><strong className="font-extrabold">{item.client_name || "A new client"}</strong>{item.client_name ? " joined your organization." : ` · ${item.message}`}</span><time className="mt-1 block text-sm text-slate-600" dateTime={item.created_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}</time></span></span>
          </button>
          {item.client_phone && <div className="pb-4 pl-10 pr-5 pt-3"><a href={messageOnWhatsApp(item)} target="_blank" rel="noopener noreferrer" aria-label={`Message ${item.client_name || "client"} on WhatsApp`} onClick={() => { if (!item.is_read) void markRead([item.id]); }} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#128C4A] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0C753B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#128C4A] focus-visible:ring-offset-2">Message on WhatsApp</a></div>}
        </article>)}
      </div>
    </PopoverContent>
  </Popover>;
}
