import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, ImagePlus, Megaphone, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type SunshinePost = {
  id: string;
  title: string;
  quote_or_body: string;
  media_url: string | null;
  media_type: "text" | "quote" | "image" | "video" | "article";
  published_date: string;
  is_published: boolean;
};

const today = () => new Date().toISOString().slice(0, 10);

export function SunshineAdminPanel({ adminId }: { adminId: string }) {
  const [posts, setPosts] = useState<SunshinePost[]>([]);
  const [form, setForm] = useState({ title: "", quote_or_body: "", media_type: "quote" as SunshinePost["media_type"], published_date: today(), media_url: "" });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = async () => {
    const { data, error: loadError } = await supabase.from("lively_life_sunshine").select("id,title,quote_or_body,media_url,media_type,published_date,is_published").order("published_date", { ascending: false }).order("created_at", { ascending: false });
    if (loadError) setError(loadError.message);
    else setPosts((data ?? []) as SunshinePost[]);
  };

  useEffect(() => { void load(); }, []);

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    let mediaUrl = form.media_url.trim() || null;
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
      const path = `${adminId}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from("lively-life-sunshine").upload(path, file, { upsert: false });
      if (uploadError) {
        setBusy(false);
        setError(uploadError.message);
        return;
      }
      mediaUrl = supabase.storage.from("lively-life-sunshine").getPublicUrl(path).data.publicUrl;
    }
    const { error: saveError } = await supabase.from("lively_life_sunshine").insert({
      title: form.title.trim(),
      quote_or_body: form.quote_or_body.trim(),
      content: form.quote_or_body.trim(),
      media_url: mediaUrl,
      media_type: file
        ? (file.type.startsWith("video/") ? "video" : "image")
        : form.media_type,
      published_date: form.published_date,
      active_date: form.published_date,
      created_by: adminId,
      is_published: true,
    });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else {
      setForm({ ...form, title: "", quote_or_body: "", media_url: "" });
      setFile(null);
      setNotice("Today's Sunshine has been published.");
      toast.success("Today's Sunshine published.");
      await load();
    }
  };

  const togglePost = async (post: SunshinePost) => {
    const { error: updateError } = await supabase.from("lively_life_sunshine").update({ is_published: !post.is_published }).eq("id", post.id);
    if (updateError) setError(updateError.message);
    else setPosts((items) => items.map((item) => item.id === post.id ? { ...item, is_published: !post.is_published } : item));
  };

  const removePost = async (post: SunshinePost) => {
    const { error: deleteError } = await supabase.from("lively_life_sunshine").delete().eq("id", post.id);
    if (deleteError) setError(deleteError.message);
    else setPosts((items) => items.filter((item) => item.id !== post.id));
  };

  return (
    <section className="rounded-3xl border border-amber-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-800"><Megaphone size={22} /></span><div><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-800">Global platform broadcast</p><h2 className="section-title">Today's Sunshine</h2></div></div>
      <p className="mt-2 text-sm text-slate-600">Publish motivation, articles, videos, or images to every client on LivelyLife.</p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      <div className="mt-5 grid gap-5 lg:grid-cols-[.85fr_1.15fr]">
        <form onSubmit={publish} className="space-y-3 rounded-2xl bg-amber-50/70 p-4">
          <label className="field-label">Title<input required maxLength={180} className="field-input mt-1" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="A little light for today" /></label>
          <label className="field-label">Quote or article body<textarea className="field-input mt-1" rows={4} value={form.quote_or_body} onChange={(event) => setForm({ ...form, quote_or_body: event.target.value })} placeholder="Write an uplifting quote or daily message" /></label>
          <label className="field-label">Post type<select className="field-input mt-1" value={form.media_type} onChange={(event) => setForm({ ...form, media_type: event.target.value as SunshinePost["media_type"] })}><option value="text">Text-only post</option><option value="quote">Quote / text</option><option value="image">Image or poster</option><option value="video">Video</option><option value="article">Article</option></select></label>
          <label className="field-label">Media URL (optional)<input type="url" className="field-input mt-1" value={form.media_url} onChange={(event) => setForm({ ...form, media_url: event.target.value })} placeholder="Paste an image, video, or article URL" /></label>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-amber-300 bg-white p-3 text-sm font-semibold text-amber-900"><ImagePlus size={18} />Upload image or video (15 MB max)<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
          {file && <p className="text-sm text-slate-600">Selected: {file.name}</p>}
          <label className="field-label">Publish date<input required type="date" className="field-input mt-1" value={form.published_date} onChange={(event) => setForm({ ...form, published_date: event.target.value })} /></label>
          <button disabled={busy} className="primary-button w-full"><Upload size={17} />{busy ? "Publishing..." : "Publish sunshine"}</button>
        </form>
        <div className="max-h-[42rem] space-y-3 overflow-y-auto pr-1">
          {posts.map((post) => <article key={post.id} className="rounded-2xl border border-amber-100 bg-[#fffdf7] p-4"><div className="flex items-start justify-between gap-3"><div><span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900"><CalendarDays size={13} />{post.published_date}{post.is_published ? " · Published" : " · Hidden"}</span><h3 className="mt-2 font-bold text-slate-900">{post.title}</h3></div><button type="button" aria-label={`Delete ${post.title}`} onClick={() => void removePost(post)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={17} /></button></div>{post.quote_or_body && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{post.quote_or_body}</p>}{post.media_url?.trim() && <a href={post.media_url.trim()} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm font-semibold text-amber-900 underline">Open media</a>}<button type="button" onClick={() => void togglePost(post)} className="mt-3 rounded-lg border border-amber-200 px-3 py-2 text-sm font-bold text-amber-900">{post.is_published ? "Hide post" : "Publish post"}</button></article>)}
          {!posts.length && <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No Sunshine broadcasts yet.</p>}
        </div>
      </div>
    </section>
  );
}
