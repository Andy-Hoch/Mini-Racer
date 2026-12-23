/** A photo from every track for its card, by track id (made with trackShots.ts). */
const photos = import.meta.glob<string>("../assets/tracks/*.webp", { eager: true, query: "?url", import: "default" });

export function trackPhoto(trackId: string): string {
  return photos[`../assets/tracks/${trackId}.webp`] ?? "";
}
