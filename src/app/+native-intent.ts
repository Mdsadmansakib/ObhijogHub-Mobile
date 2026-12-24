/** Opens the screenshot tool when another app shares a picture or text with this one. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  // The share intent arrives as `obhijoghub://expo-sharing`.
  return /^[\w.+-]+:\/\/expo-sharing\b/.test(path) ? `/capture?shared=${Date.now()}` : path;
}
