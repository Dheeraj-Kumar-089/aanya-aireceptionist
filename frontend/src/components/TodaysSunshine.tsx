import { useCallback, useEffect, useState } from "react";
import { Heart, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Post = {
  id: string;
  title: string;
  content: string;
  media_url: string | null;
  media_type: "text" | "quote" | "image" | "video" | "article";
};

const currentDate = () => new Date().toISOString().slice(0, 10);

function youtubeEmbedUrl(mediaUrl: string) {
  try {
    const url = new URL(mediaUrl);
    if (url.protocol !== "https:") return null;
    let videoId = "";
    if (url.hostname === "youtu.be") videoId = url.pathname.slice(1);
    else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      videoId = url.pathname === "/watch" ? url.searchParams.get("v") ?? "" : url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1] ?? "";
    }
    return /^[\w-]{11}$/.test(videoId) ? `https://www.youtube-nocookie.com/embed/${videoId}` : null;
  } catch {
    return null;
  }
}

function isDirectVideo(mediaUrl: string) {
  try {
    const url = new URL(mediaUrl);
    return url.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function TodaysSunshine() {
  const [post, setPost] = useState<Post | null>(null);
  const [today, setToday] = useState(currentDate());

  const loadPost = useCallback(async () => {
    const { data, error: loadError } = await supabase.from("lively_life_sunshine").select("id,title,content,media_url,media_type").lte("published_date", today).eq("is_published", true).order("published_date", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
    setPost(loadError ? null : data as Post | null);
  }, [today]);

  useEffect(() => { void loadPost(); }, [loadPost]);

  useEffect(() => {
    const channel = supabase.channel("todays-sunshine-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "lively_life_sunshine" }, () => { void loadPost(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadPost]);

  useEffect(() => {
    const now = new Date();
    const nextDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    const timer = window.setTimeout(() => setToday(currentDate()), nextDay.getTime() - now.getTime());
    return () => window.clearTimeout(timer);
  }, [today]);

  const mediaUrl = post?.media_url?.trim() ?? "";
  const hasMedia = Boolean(mediaUrl) && post?.media_type !== "text";
  const embedUrl = hasMedia && post?.media_type === "video" ? youtubeEmbedUrl(mediaUrl) : null;
  const directVideo = hasMedia && post?.media_type === "video" && isDirectVideo(mediaUrl);
  const textOnly = !hasMedia;

  return (
    <section aria-labelledby="sunshine-title" className="overflow-hidden rounded-2xl border border-amber-200 bg-[#FEF9E7] shadow-sm">
      <div className="flex items-center gap-3 px-4 py-3 sm:px-5"><div><p className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-900"><Sparkles size={17} aria-hidden="true" />A little light from livelyLife</p><h2 id="sunshine-title" className="text-2xl font-extrabold text-slate-950 sm:text-3xl">Today&apos;s Sunshine</h2></div></div>
      {post ? <article className="p-4 sm:p-5" data-testid="sunshine-post">
        {hasMedia && <div className="mb-3 max-h-56 overflow-hidden rounded-xl border border-amber-100 bg-white">
          {post.media_type === "image" && <img src={mediaUrl} alt={post.title} className="aspect-[16/9] max-h-56 w-full object-cover" loading="lazy" />}
          {embedUrl && <iframe src={embedUrl} title={post.title} className="aspect-video max-h-56 w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />}
          {directVideo && <video controls preload="metadata" className="aspect-video max-h-56 w-full bg-slate-950"><source src={mediaUrl} /></video>}
        </div>}
        <div className={`${textOnly ? "rounded-xl border border-amber-100 bg-white p-4 shadow-sm sm:p-5" : ""} ${textOnly || post.media_type === "quote" ? "text-center" : ""}`}>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-sm font-bold text-amber-900"><Heart size={15} />{textOnly || post.media_type === "quote" ? "Daily motivation" : post.media_type === "image" ? "Daily inspiration" : post.media_type === "video" ? "Uplifting video" : "Wellness article"}</span>
          <h3 className="mt-2 text-xl font-bold text-slate-950 sm:text-2xl">{post.title}</h3>
          {post.content && <p className={`mt-2 whitespace-pre-wrap text-lg font-medium leading-relaxed text-slate-900 sm:text-xl ${textOnly || post.media_type === "quote" ? "mx-auto max-w-3xl italic" : ""}`}>{post.content}</p>}
          {hasMedia && post.media_type === "article" && <a href={mediaUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-full bg-amber-700 px-4 py-2 text-sm font-bold text-white hover:bg-amber-800">Read the full article</a>}
          {hasMedia && post.media_type === "video" && !embedUrl && !directVideo && <a href={mediaUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-full bg-amber-700 px-4 py-2 text-sm font-bold text-white hover:bg-amber-800">Open video</a>}
        </div>
      </article> : <p className="px-4 pb-4 pt-1 text-base leading-relaxed text-slate-900">Take a breath, celebrate a small win, and carry a little sunshine into your day.</p>}
    </section>
  );
}
