/** Builds the shareable invite URL for a room, keeping the current origin. */
export function getInviteUrl(code: string): string {
  const url = new URL(window.location.href);
  url.hash = `#/room/${code}`;
  return url.toString();
}
