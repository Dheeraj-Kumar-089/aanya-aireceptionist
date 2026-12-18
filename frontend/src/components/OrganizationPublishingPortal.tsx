import { useEffect, useState, type FormEvent } from "react";
import { ImagePlus, Megaphone, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { postMediaKind } from "@/components/postMedia";

type Post = {
  id: string;
  author_id: string;
  author_name: string;
  title: string;
  body: string;
  media_url: string | null;
  media_type: "article" | "image" | "video";
  is_active: boolean;
  created_at: string;
};

export function OrganizationPublishingPortal({ organizationId, authorId }: { organizationId: string; authorId: string }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mediaType, setMediaType] = useState<Post["media_type"]>("article");
  const [mediaUrl, setMediaUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadPosts = async () => {
    const { data, error: loadError } = await supabase.from("organization_posts").select("id,author_id,title,body,media_url,media_type,is_active,created_at").eq("organization_id", organizationId).order("created_at", { ascending: false });
    if (loadError) {
      setError(loadError.message);
      return;
    }
    const postRows = data ?? [];
    const authorIds = [...new Set(postRows.map(post => post.author_id))];
    const profileAuthors = authorIds.length
      ? (await supabase.from("profiles").select("id,full_name").in("id", authorIds)).data ?? []
      : [];
    const teamAuthors = authorIds.length
      ? (await supabase.from("team_members").select("user_id,full_name").eq("organization_id", organizationId).in("user_id", authorIds)).data ?? []
      : [];
    const authorNames = new Map(profileAuthors.map(author => [author.id, author.full_name]));
    teamAuthors.forEach(author => {
      if (author.user_id) authorNames.set(author.user_id, author.full_name);
    });
    setPosts(postRows.map(post => ({ ...post, author_name: authorNames.get(post.author_id) ?? "Organization team" })) as Post[]);
  };

  useEffect(() => { void loadPosts(); }, [organizationId]);

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    let uploadedUrl = mediaUrl.trim() || null;
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
      const path = `${organizationId}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from("organization-post-media").upload(path, file, { upsert: false });
      if (uploadError) {
        setBusy(false);
        setError(uploadError.message);
        return;
      }
      uploadedUrl = supabase.storage.from("organization-post-media").getPublicUrl(path).data.publicUrl;
    }
    const { error: saveError } = await supabase.from("organization_posts").insert({
      organization_id: organizationId,
      author_id: authorId,
      title: title.trim(),
      body: body.trim(),
      media_url: uploadedUrl,
      media_type: file && mediaType === "article" ? (file.type.startsWith("video/") ? "video" : "image") : mediaType,
      is_active: true,
    });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else {
      setTitle("");
      setBody("");
      setMediaUrl("");
      setFile(null);
      setNotice("Announcement published to your clients.");
      await loadPosts();
    }
  };

  const toggleActive = async (post: Post) => {
    const { error: updateError } = await supabase.from("organization_posts").update({ is_active: !post.is_active }).eq("id", post.id);
    if (updateError) setError(updateError.message);
    else setPosts((items) => items.map((item) => item.id === post.id ? { ...item, is_active: !post.is_active } : item));
  };

  const removePost = async (post: Post) => {
    const { error: deleteError } = await supabase.from("organization_posts").delete().eq("id", post.id);
    if (deleteError) setError(deleteError.message);
    else setPosts((items) => items.filter((item) => item.id !== post.id));
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
      <section className="order-1 rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><Megaphone size={21} /></span><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Publishing portal</p><h2 className="section-title">Create an announcement</h2></div></div>
        <p className="mt-2 text-sm text-slate-500">Share articles, updates, posters, images, or promotional videos with your organization&apos;s clients.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <form onSubmit={publish} className="mt-5 space-y-3">
          <input required maxLength={180} className="field-input" placeholder="Post title" value={title} onChange={(event) => setTitle(event.target.value)} />
          <textarea className="field-input" rows={6} placeholder="Write your article or announcement..." value={body} onChange={(event) => setBody(event.target.value)} />
          <label className="field-label">Media type<select className="field-input mt-1" value={mediaType} onChange={(event) => setMediaType(event.target.value as Post["media_type"])}><option value="article">Article / announcement</option><option value="image">Image or poster</option><option value="video">Promotional video</option></select></label>
          <label className="field-label">Media link (optional)<input type="url" className="field-input mt-1" placeholder="https://..." value={mediaUrl} onChange={(event) => setMediaUrl(event.target.value)} /></label>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-emerald-200 p-3 text-sm font-semibold text-emerald-800"><ImagePlus size={18} />Upload image, poster, or video (15 MB max)<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
          {file && <p className="text-sm text-slate-600">Selected: {file.name}</p>}
          <button disabled={busy} className="primary-button w-full"><Upload size={17} />{busy ? "Publishing..." : "Publish to client feed"}</button>
        </form>
      </section>
      <section className="order-2 rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
        <h2 className="section-title">Organization Posts</h2>
        <p className="mt-1 text-sm text-slate-500">Active posts are visible on your clients&apos; dashboard. Inactive posts are hidden from clients.</p>
        <div className="mt-4 space-y-3">
          {posts.map((post) => <article key={post.id} className="rounded-2xl border border-l-4 border-emerald-100 border-l-emerald-500 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-3"><div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${post.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{post.is_active ? "Active" : "Hidden"}</span><h3 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">{post.title}</h3></div><button type="button" aria-label={`Delete ${post.title}`} onClick={() => void removePost(post)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={17} /></button></div>
            <p className="mt-1 text-xs font-semibold text-slate-500">Posted by {post.author_name}</p>
            {post.body && <p className="mt-2 whitespace-pre-line text-base font-medium leading-relaxed text-slate-800">{post.body}</p>}
            {post.media_url && postMediaKind(post.media_type, post.media_url) === "image" && <div className="mt-3 overflow-hidden rounded-xl bg-muted/30"><img src={post.media_url} alt={post.title} loading="lazy" className="mx-auto block h-auto w-auto max-h-[380px] max-w-full rounded-xl object-contain sm:max-h-[440px]" /></div>}
            {post.media_url && postMediaKind(post.media_type, post.media_url) === "video" && <video controls playsInline preload="metadata" className="mx-auto mt-3 block h-auto w-auto max-h-[420px] max-w-full rounded-xl bg-black"><source src={post.media_url} /></video>}
            {post.media_url && postMediaKind(post.media_type, post.media_url) === "article" && <a href={post.media_url} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm font-semibold text-emerald-800 underline">Open article</a>}
            <button type="button" onClick={() => void toggleActive(post)} className="mt-3 rounded-lg border border-emerald-200 px-3 py-2 text-sm font-bold text-emerald-800">{post.is_active ? "Hide from clients" : "Publish to clients"}</button>
          </article>)}
          {!posts.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No announcements yet. Publish your first post above.</p>}
        </div>
      </section>
    </div>
  );
}
