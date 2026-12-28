// v133: a markdown artifact formatted in the Artifacts tab's viewer (components/MarkdownDoc.tsx): where its images
// load from and what its links do. Pure.

/**
 * An image's URL: a relative path resolved against the file's own `mc-artifact://` URL (`base`, its folder's
 * screenshots), an absolute one as written (the window's CSP only lets GitHub's and the artifacts' through).
 * Undefined until the base is known, so nothing is requested from the window's own origin.
 */
export function docImageSrc(src: string | undefined, base: string | null): string | undefined {
  if (!src) return undefined
  if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return src
  if (!base) return undefined
  try {
    return new URL(src, base).href
  } catch {
    return undefined
  }
}

/** Whether a link opens in the browser (the web); any other (a relative path, an anchor, mail) leads nowhere */
export function opensInBrowser(href: string | undefined): boolean {
  return !!href && /^https?:\/\//i.test(href)
}
