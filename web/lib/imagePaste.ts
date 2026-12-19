// Images pasted into a comment (v22), the text side: like github.com, a placeholder goes in at the cursor while the
// image uploads, then becomes its markdown. Pure, test/image-upload.test.ts.

let uploads = 0

/** `![Uploading image.png…]()`, numbered so two pasted screenshots (both "image.png") don't share one */
export function uploadPlaceholder(name: string): string {
  uploads += 1
  return `![Uploading ${altText(name)} (${uploads})…]()`
}

const PENDING = /!\[Uploading [^\]]*…\]\(\)/

/** An image is still uploading: posting now would post its placeholder */
export const hasPendingUpload = (body: string): boolean => PENDING.test(body)

/** The file name without its extension, without what would end the alt text */
export const altText = (name: string): string => name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '') || 'image'

export const imageMarkdown = (name: string, url: string): string => `![${altText(name)}](${url})`

/** `body` with `text` replacing the selection [start, end) */
export const insertAt = (body: string, start: number, end: number, text: string): string =>
  body.slice(0, start) + text + body.slice(end)

/**
 * `text` on lines of its own in place of the selection [start, end), like github.com puts a pasted image;
 * `cursor` is right after it
 */
export function insertBlock(body: string, start: number, end: number, text: string): { body: string; cursor: number } {
  const before = start > 0 && body[start - 1] !== '\n' ? '\n' : ''
  const after = end < body.length && body[end] !== '\n' ? '\n' : ''
  return { body: insertAt(body, start, end, before + text + after), cursor: start + before.length + text.length }
}

/** Replaces the placeholder (if the user hasn't deleted it); an empty `text` removes it */
export const replacePlaceholder = (body: string, placeholder: string, text: string): string => body.replace(placeholder, () => text)
