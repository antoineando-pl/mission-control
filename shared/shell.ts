/** Quotes an argument for a shell command (typed into a terminal or copied to the clipboard). */
export const shellQuote = (s: string) => (/^[\w./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)
