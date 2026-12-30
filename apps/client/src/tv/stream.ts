/**
 * Streaming mode of the TV: the picture goes out to strangers, so the code of the lobby
 * must not show up anywhere, neither on the page nor in the address bar.
 */

export function isStream(search: string): boolean {
  return new URLSearchParams(search).has("stream");
}

/** The address of the TV page. While streaming it does not give the code away. */
export function tvPath(code: string | null, stream: boolean): string {
  return stream ? "/tv?stream" : code ? `/tv/${code}` : "/tv";
}
