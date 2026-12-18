export function postMediaKind(mediaType: "article" | "image" | "video", mediaUrl: string) {
  if (mediaType !== "article") return mediaType;
  try {
    const path = new URL(mediaUrl).pathname;
    if (/\.(jpe?g|png|gif|webp|avif)$/i.test(path)) return "image";
    if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(path)) return "video";
  } catch {
    return "article";
  }
  return "article";
}
