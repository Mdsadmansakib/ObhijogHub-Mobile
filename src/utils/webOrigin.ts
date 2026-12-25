/** The site part of an address, such as "https://example.com", or '' if it is not a web address. */
export function webOrigin(url: string): string {
  return /^https?:\/\/[^/?#]+/i.exec(url)?.[0].toLowerCase() ?? '';
}

/**
 * Whether a web view message came from our page's site. iPhones report the full page address with
 * a message, but Android reports only the site, so comparing whole addresses drops every message.
 */
export function isFromSite(messageUrl: string, pageUrl: string): boolean {
  const origin = webOrigin(pageUrl);
  return origin !== '' && webOrigin(messageUrl) === origin;
}
