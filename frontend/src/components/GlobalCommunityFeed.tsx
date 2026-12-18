import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HeartHandshake, Megaphone, MessageCircle, Send, Sparkles, Star, X, Upload, Loader2, Video, Image, Pencil, Trash2, Heart } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Category = "General Wellness" | "Product Reviews" | "Help & Funding" | "Club Announcements";
type Product = { id: string; name: string };
type Comment = { id: string; post_id: string; author_id: string; body: string; created_at: string };
type Post = {
  id: string;
  author_id: string;
  category: Category;
  title: string;
  body: string;
  product_id: string | null;
  funding_goal: number | null;
  campaign_url: string | null;
  media_url: string | null;
  media_type: "none" | "image" | "video";
  created_at: string;
  product?: Product | null;
  comments: Comment[];
};
const categories: Category[] = ["General Wellness", "Product Reviews", "Club Announcements", "Help & Funding"];

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024; // 8 MB
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50 MB

function getMediaType(file: File): "image" | "video" | null {
  if (ALLOWED_IMAGE_TYPES.includes(file.type)) return "image";
  if (ALLOWED_VIDEO_TYPES.includes(file.type)) return "video";
  return null;
}

function validateFile(file: File): string | null {
  const type = getMediaType(file);
  if (!type) return "Please select a valid image (JPEG, PNG, WebP, GIF) or video (MP4, WebM, MOV) file.";
  if (type === "image" && file.size > MAX_IMAGE_SIZE) return "Image must be 8 MB or smaller.";
  if (type === "video" && file.size > MAX_VIDEO_SIZE) return "Video must be 50 MB or smaller.";
  return null;
}

export function GlobalCommunityFeed({ userId }: { userId: string | null }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [reactionCounts, setReactionCounts] = useState<Record<string, number>>({});
  const [likedPostIds, setLikedPostIds] = useState<string[]>([]);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [filter, setFilter] = useState<Category | "All" | "Mine">("All");
  const [form, setForm] = useState({
    category: "General Wellness" as Category,
    title: "",
    body: "",
    product_id: "",
    funding_goal: "",
    campaign_url: "",
  });
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ category: "General Wellness" as Category, title: "", body: "" });
  const [busy, setBusy] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Media upload state
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | null>(null);
  const [mediaError, setMediaError] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const load = useCallback(async () => {
    const [postResult, commentResult, productResult, reactionResult] = await Promise.all([
      supabase.from("community_posts").select("id,author_id,category,title,body,product_id,funding_goal,campaign_url,media_url,media_type,created_at").order("created_at", { ascending: false }),
      supabase.from("community_comments").select("id,post_id,author_id,body,created_at").order("created_at", { ascending: true }),
      userId ? supabase.from("products").select("id,name").eq("is_available", true).order("name") : Promise.resolve({ data: [], error: null }),
      userId ? supabase.from("community_reactions").select("post_id,user_id").eq("reaction_type", "like") : Promise.resolve({ data: [], error: null }),
    ]);
    const firstError = postResult.error || commentResult.error || productResult.error || reactionResult.error;
    if (firstError) {
      setError(firstError.message);
      return;
    }
    const comments = (commentResult.data ?? []) as Comment[];
    const productsById = new Map(((productResult.data ?? []) as Product[]).map(product => [product.id, product]));
    const rows = (postResult.data ?? []) as unknown as Omit<Post, "comments">[];
    const reactions = (reactionResult.data ?? []) as { post_id: string; user_id: string }[];
    setPosts(rows.map(row => ({ ...row, product: row.product_id ? productsById.get(row.product_id) ?? null : null, comments: comments.filter(comment => comment.post_id === row.id) })));
    setProducts((productResult.data ?? []) as Product[]);
    setReactionCounts(reactions.reduce<Record<string, number>>((counts, reaction) => ({ ...counts, [reaction.post_id]: (counts[reaction.post_id] ?? 0) + 1 }), {}));
    setLikedPostIds(reactions.filter(reaction => reaction.user_id === userId).map(reaction => reaction.post_id));
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel(`global-community-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_posts" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_comments" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load, userId]);

  const handleFileSelect = (file: File) => {
    const validationError = validateFile(file);
    if (validationError) {
      setMediaError(validationError);
      return;
    }
    setMediaError("");
    const type = getMediaType(file);
    if (!type) return;
    setMediaFile(file);
    setMediaType(type);
    setMediaPreview(URL.createObjectURL(file));
  };

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) handleFileSelect(file);
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const file = event.dataTransfer.files[0];
    if (file) handleFileSelect(file);
  };

  const removeMedia = () => {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(null);
    setMediaPreview(null);
    setMediaType(null);
    setMediaError("");
  };

  const uploadMedia = async (file: File, userId: string): Promise<string> => {
    const fileExt = file.name.split(".").pop();
    const fileName = `${userId}/${Date.now()}.${fileExt}`;
    const { data, error: uploadError } = await supabase.storage
      .from("community-media")
      .upload(fileName, file, {
        cacheControl: "3600",
        upsert: false,
      });
    if (uploadError) throw uploadError;
    const { data: publicUrlData } = supabase.storage.from("community-media").getPublicUrl(data.path);
    return publicUrlData.publicUrl;
  };

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    if (!userId) return setShowAuthPrompt(true);
    setBusy(true);
    setError("");
    setNotice("");

    let mediaUrl: string | null = null;
    let finalMediaType: "none" | "image" | "video" = "none";

    if (mediaFile) {
      setIsUploading(true);
      setUploadProgress(0);
      try {
        // Simulate progress updates
        const progressInterval = setInterval(() => {
          setUploadProgress((prev) => (prev === null ? 10 : Math.min(prev + 10, 90)));
        }, 100);

        mediaUrl = await uploadMedia(mediaFile, userId);
        finalMediaType = mediaType || "none";

        clearInterval(progressInterval);
        setUploadProgress(100);
      } catch (err) {
        setIsUploading(false);
        setUploadProgress(null);
        setError(err instanceof Error ? err.message : "Failed to upload media");
        setBusy(false);
        return;
      }
      setIsUploading(false);
      setUploadProgress(null);
    }

    const { error: saveError } = await supabase.from("community_posts").insert({
      author_id: userId,
      category: form.category,
      title: form.title.trim(),
      body: form.body.trim(),
      product_id: form.category === "Product Reviews" ? form.product_id || null : null,
      funding_goal: form.category === "Help & Funding" && form.funding_goal ? Number(form.funding_goal) : null,
      campaign_url: form.category === "Help & Funding" ? form.campaign_url.trim() || null : null,
      media_url: mediaUrl,
      media_type: finalMediaType,
    });

    setBusy(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }

    // Clean up media preview
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(null);
    setMediaPreview(null);
    setMediaType(null);

    setForm({
      category: "General Wellness",
      title: "",
      body: "",
      product_id: "",
      funding_goal: "",
      campaign_url: "",
    });
    setNotice("Your post is now part of the global community feed.");
    setComposerOpen(false);
    toast.success("Post published.");
    await load();
  };

  const beginPostEdit = (post: Post) => {
    if (!userId) return setShowAuthPrompt(true);
    setEditingPostId(post.id);
    setEditDraft({ category: post.category, title: post.title, body: post.body });
    setError("");
  };

  const savePostEdit = async (post: Post) => {
    if (!userId) return setShowAuthPrompt(true);
    const title = editDraft.title.trim();
    const body = editDraft.body.trim();
    if (!title || !body) return;
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase.from("community_posts")
      .update({ category: editDraft.category, title, body })
      .eq("id", post.id)
      .eq("author_id", userId);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setPosts(items => items.map(item => item.id === post.id ? { ...item, category: editDraft.category, title, body } : item));
    setEditingPostId(null);
    toast.success("Post updated.");
  };

  const deletePost = async (post: Post) => {
    if (!userId) return setShowAuthPrompt(true);
    if (!window.confirm("Delete this post? This will also remove its comments.")) return;
    setError("");
    const { error: deleteError } = await supabase.from("community_posts")
      .delete()
      .eq("id", post.id)
      .eq("author_id", userId);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setPosts(items => items.filter(item => item.id !== post.id));
    toast.success("Post deleted.");
  };

  const submitComment = async (event: FormEvent, postId: string) => {
    event.preventDefault();
    if (!userId) return setShowAuthPrompt(true);
    const body = (commentDrafts[postId] ?? "").trim();
    if (!body) return;
    setBusy(true);
    setError("");
    const { error: saveError } = await supabase.from("community_comments").insert({
      post_id: postId,
      author_id: userId,
      body,
    });
    setBusy(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    setCommentDrafts((drafts) => ({ ...drafts, [postId]: "" }));
    toast.success("Comment posted.");
    await load();
  };

  const toggleLike = async (postId: string) => {
    if (!userId) return setShowAuthPrompt(true);
    const alreadyLiked = likedPostIds.includes(postId);
    const result = alreadyLiked
      ? await supabase.from("community_reactions").delete().eq("post_id", postId).eq("user_id", userId).eq("reaction_type", "like")
      : await supabase.from("community_reactions").insert({ post_id: postId, user_id: userId, reaction_type: "like" });
    if (result.error) { setError(result.error.message); return; }
    setLikedPostIds(ids => alreadyLiked ? ids.filter(id => id !== postId) : [...ids, postId]);
    setReactionCounts(counts => ({ ...counts, [postId]: Math.max(0, (counts[postId] ?? 0) + (alreadyLiked ? -1 : 1)) }));
  };

  const visible = posts.filter(
    (post) =>
      (filter === "All" || (filter === "Mine" && !userId) || post.category === filter) &&
      (filter !== "Mine" || !userId || post.author_id === userId)
  );

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl bg-[#eaf6ed] p-5 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-700 text-white">
            <HeartHandshake size={24} />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-800">
              One community, across every organization
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Global Community Feed
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700">
              Share wellness ideas, review products, or ask for help. Every registered member can join the conversation.
            </p>
          </div>
        </div>
      </section>

      {!userId && <section className="flex flex-col gap-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><p className="text-base font-semibold leading-7 text-emerald-950">Welcome to the livelyLife Global Community! Sign in or join a wellness organization to share your story, like, and comment.</p><div className="flex shrink-0 flex-col gap-2 sm:flex-row"><a href="/login" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-emerald-800 px-5 font-bold text-white hover:bg-emerald-900">Log In</a><a href="/register?role=client" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-emerald-800 bg-white px-5 font-bold text-emerald-950 hover:bg-emerald-100">Join Now</a></div></section>}
      {showAuthPrompt && !userId && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-950"><p className="font-semibold">Please log in or sign up to like, comment, or share a post.</p><div className="flex gap-2"><a href="/login" className="rounded-lg bg-sky-800 px-4 py-2 font-bold text-white">Log In</a><a href="/register?role=client" className="rounded-lg border border-sky-800 bg-white px-4 py-2 font-bold text-sky-950">Sign Up</a><button type="button" onClick={() => setShowAuthPrompt(false)} className="rounded-lg px-3 py-2 font-bold text-sky-900">Dismiss</button></div></div>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      {userId && <section className="rounded-2xl border border-emerald-100 bg-white p-4 sm:p-5">
        <button type="button" onClick={() => setComposerOpen(open => !open)} aria-expanded={composerOpen} className="flex w-full items-center justify-between gap-3 text-left">
          <span><span className="block text-lg font-extrabold text-slate-900">✍️ Create a Post</span><span className="mt-0.5 block text-sm text-slate-500">Share a wellness thought, review, or request for support.</span></span>
          <span className="rounded-full bg-emerald-100 px-4 py-2 text-sm font-bold text-emerald-800">{composerOpen ? "Close" : "Write"}</span>
        </button>
        {composerOpen && <form onSubmit={publish} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="field-label">
            Category
            <select
              className="field-input mt-1"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as Category })}
            >
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Post title
            <input
              required
              maxLength={140}
              className="field-input mt-1"
              placeholder="Give your post a clear title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          {form.category === "Product Reviews" && (
            <label className="field-label sm:col-span-2">
              Product (optional)
              <select
                className="field-input mt-1"
                value={form.product_id}
                onChange={(e) => setForm({ ...form, product_id: e.target.value })}
              >
                <option value="">General product discussion</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {form.category === "Help & Funding" && (
            <>
              <label className="field-label">
                Funding goal (optional)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="field-input mt-1"
                  placeholder="Amount"
                  value={form.funding_goal}
                  onChange={(e) => setForm({ ...form, funding_goal: e.target.value })}
                />
              </label>
              <label className="field-label">
                Campaign / aid link (optional)
                <input
                  type="url"
                  className="field-input mt-1"
                  placeholder="https://…"
                  value={form.campaign_url}
                  onChange={(e) => setForm({ ...form, campaign_url: e.target.value })}
                />
              </label>
            </>
          )}
          <label className="field-label sm:col-span-2">
            Your story or message
            <textarea
              required
              maxLength={6000}
              rows={3}
              className="field-input mt-1"
              placeholder={
                form.category === "Help & Funding"
                  ? "Share the situation, what support is needed, and how the community can help…"
                  : "Share your thoughts with the community…"
              }
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
          </label>

          {/* Media Upload Section */}
          <div className="sm:col-span-2">
            <label className="field-label">Upload Photo or Video (Optional)</label>
            <div className="mt-1">
              {mediaPreview ? (
                <div className="relative group">
                  {mediaType === "image" && (
                    <div className="relative aspect-video max-h-[300px] rounded-xl overflow-hidden bg-slate-100">
                      <img
                        src={mediaPreview}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={removeMedia}
                        className="absolute top-2 right-2 rounded-full bg-black/50 p-1 text-white hover:bg-black/70 transition-colors"
                        aria-label="Remove media"
                      >
                        <X size={16} />
                      </button>
                      <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/50 px-2 py-1 text-xs text-white">
                        <Image size={12} />
                        Image
                      </span>
                    </div>
                  )}
                  {mediaType === "video" && (
                    <div className="relative aspect-video max-h-[300px] rounded-xl overflow-hidden bg-black">
                      <video
                        src={mediaPreview}
                        controls
                        className="w-full h-full"
                        preload="metadata"
                      />
                      <button
                        type="button"
                        onClick={removeMedia}
                        className="absolute top-2 right-2 rounded-full bg-black/50 p-1 text-white hover:bg-black/70 transition-colors"
                        aria-label="Remove media"
                      >
                        <X size={16} />
                      </button>
                      <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/50 px-2 py-1 text-xs text-white">
                        <Video size={12} />
                        Video
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="relative border-2 border-dashed border-emerald-200 rounded-2xl p-4 text-center hover:border-emerald-400 hover:bg-emerald-50 transition-colors cursor-pointer"
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                >
                  <input
                    type="file"
                    id="media-upload"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    onChange={handleFileInputChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label="Upload photo or video"
                  />
                  <label htmlFor="media-upload" className="cursor-pointer">
                    <div className="flex flex-col items-center gap-3">
                      <Upload className="h-7 w-7 text-emerald-500" />
                      <div>
                        <p className="text-sm font-medium text-slate-700">Drag & drop or click to upload</p>
                        <p className="text-xs text-slate-500">
                          Images: JPEG, PNG, WebP, GIF (max 8 MB)
                          <br />
                          Videos: MP4, WebM, MOV (max 50 MB)
                        </p>
                      </div>
                    </div>
                  </label>
                </div>
              )}
              {mediaError && (
                <p className="mt-2 text-sm text-red-600" role="alert">
                  {mediaError}
                </p>
              )}
            </div>
          </div>

          {isUploading && uploadProgress !== null && (
            <div className="sm:col-span-2">
              <div className="flex items-center gap-2 text-sm text-emerald-700">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Uploading media... {uploadProgress}%</span>
              </div>
              <div className="mt-1 h-2 w-full bg-emerald-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <button disabled={busy || isUploading} className="primary-button sm:col-span-2">
            <Send size={16} />
            {isUploading ? "Uploading & Publishing…" : "Publish to community"}
          </button>
        </form>}
      </section>}

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filter community posts">
        {([...(["All", ...categories] as const), ...(userId ? ["Mine" as const] : [])]).map((item) => (
          <button
            key={item}
            onClick={() => setFilter(item)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
              filter === item
                ? "bg-emerald-700 text-white"
                : "bg-white text-slate-700 ring-1 ring-emerald-100 hover:bg-emerald-50"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {visible.map((post) => (
          <article key={post.id} className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                {post.category === "Product Reviews" ? (
                  <Star size={14} />
                ) : post.category === "Help & Funding" ? (
                  <HeartHandshake size={14} />
                ) : (
                  <Sparkles size={14} />
                )}
                {post.category}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  {post.author_id === userId ? "You" : "Community member"} ·{" "}
                  {new Date(post.created_at).toLocaleDateString()}
                </span>
                {post.author_id === userId && <div className="flex items-center gap-1">
                  <button type="button" aria-label={`Edit ${post.title}`} onClick={() => beginPostEdit(post)} className="rounded-lg p-2 text-slate-600 hover:bg-emerald-50 hover:text-emerald-800"><Pencil size={16} /></button>
                  <button type="button" aria-label={`Delete ${post.title}`} onClick={() => void deletePost(post)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={16} /></button>
                </div>}
              </div>
            </div>
            {editingPostId === post.id ? <div className="mt-3 space-y-3">
              <label className="field-label block">Category<select className="field-input mt-1" value={editDraft.category} onChange={event => setEditDraft(draft => ({ ...draft, category: event.target.value as Category }))}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>
              <label className="field-label block">Title<input required maxLength={140} className="field-input mt-1" value={editDraft.title} onChange={event => setEditDraft(draft => ({ ...draft, title: event.target.value }))} /></label>
              <label className="field-label block">Story / Message<textarea required maxLength={6000} rows={4} className="field-input mt-1" value={editDraft.body} onChange={event => setEditDraft(draft => ({ ...draft, body: event.target.value }))} /></label>
              <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void savePostEdit(post)} className="primary-button">Save</button><button type="button" onClick={() => setEditingPostId(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancel</button></div>
            </div> : <>
              <h2 className="mt-3 text-xl font-extrabold text-slate-950 sm:text-2xl">{post.title}</h2>
              {post.product && <p className="mt-1 text-base font-semibold text-emerald-900">Product discussion · {post.product.name}</p>}
              <p className="mt-3 whitespace-pre-line text-lg font-medium leading-relaxed text-slate-900">{post.body}</p>
            </>}

            {/* Media Display */}
            {(post.media_url && post.media_type !== "none") && (
              <div className="mt-4">
                {post.media_type === "video" && (
                  <div className="relative rounded-xl overflow-hidden bg-black">
                    <video
                      src={post.media_url}
                      controls
                      playsInline
                      preload="metadata"
                      className="rounded-xl max-h-[480px] w-full"
                    />
                  </div>
                )}
                {post.media_type === "image" && (
                  <img
                    src={post.media_url}
                    alt={post.title}
                    className="rounded-xl object-cover max-h-[480px] w-full"
                    loading="lazy"
                  />
                )}
              </div>
            )}

            {(post.funding_goal !== null || post.campaign_url) && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-4">
                {post.funding_goal !== null && (
                  <p className="text-sm font-bold text-amber-950">
                    Funding goal: ₹{Number(post.funding_goal).toLocaleString("en-IN")}
                  </p>
                )}
                {post.campaign_url && (
                  <a
                    href={post.campaign_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white hover:bg-amber-800"
                  >
                    View support campaign
                  </a>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => void toggleLike(post.id)} aria-pressed={likedPostIds.includes(post.id)} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-bold ${likedPostIds.includes(post.id) ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-800 hover:bg-rose-50"}`}><Heart size={17} fill={likedPostIds.includes(post.id) ? "currentColor" : "none"}/>{likedPostIds.includes(post.id) ? "Liked" : "Like"} · {reactionCounts[post.id] ?? 0}</button>
              {!userId && <button type="button" onClick={() => setShowAuthPrompt(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-100 px-4 font-bold text-slate-800 hover:bg-sky-50"><MessageCircle size={17}/>Comment</button>}
            </div>
            <div className="mt-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <MessageCircle size={16} />
                Community comments · {post.comments.length}
              </h3>
              <div className="mt-3 space-y-2">
                {post.comments.map((comment) => (
                  <p key={comment.id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    <b className="mr-2 text-slate-900">
                      {comment.author_id === userId ? "You" : "Community member"}
                    </b>
                    {comment.body}
                  </p>
                ))}
              </div>
              {userId ? <form onSubmit={(e) => void submitComment(e, post.id)} className="mt-3 flex gap-2">
                <input
                  maxLength={2000}
                  className="field-input min-w-0"
                  aria-label="Write a comment"
                  placeholder="Join the conversation…"
                  value={commentDrafts[post.id] ?? ""}
                  onChange={(e) =>
                    setCommentDrafts({ ...commentDrafts, [post.id]: e.target.value })
                  }
                />
                <button disabled={busy} className="primary-button shrink-0" aria-label="Post comment">
                  <Send size={16} />
                </button>
              </form> : null}
            </div>
          </article>
        ))}
        {visible.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-sm text-slate-500">
            No posts here yet. Be the first to share.
          </p>
        )}
      </div>
    </div>
  );
}