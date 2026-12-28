// Syntax highlighting for the Artifacts tab viewer: Shiki (VS Code's TextMate grammars) with its JavaScript
// regex engine (no WASM), GitHub's light theme like the rest of the app. The highlighter and each language are
// loaded on first use, so only the languages actually viewed are ever downloaded and compiled.
import type { HighlighterCore, LanguageInput } from 'shiki/core'

const THEME = 'github-light'

/** Highlighting a big file blocks the UI; above these, the viewer shows plain text. */
export const HIGHLIGHT_MAX_CHARS = 300_000
export const HIGHLIGHT_MAX_LINES = 10_000

const LANGS: Record<string, () => LanguageInput> = {
  typescript: () => import('shiki/langs/typescript.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  jsonc: () => import('shiki/langs/jsonc.mjs'),
  ruby: () => import('shiki/langs/ruby.mjs'),
  erb: () => import('shiki/langs/erb.mjs'),
  haml: () => import('shiki/langs/haml.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  scss: () => import('shiki/langs/scss.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  shellscript: () => import('shiki/langs/shellscript.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  graphql: () => import('shiki/langs/graphql.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  dockerfile: () => import('shiki/langs/dockerfile.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
  ini: () => import('shiki/langs/ini.mjs'),
  dotenv: () => import('shiki/langs/dotenv.mjs'),
}

const BY_EXT: Record<string, string> = {
  ts: 'typescript', mts: 'typescript', cts: 'typescript',
  tsx: 'tsx',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript',
  jsx: 'jsx',
  json: 'json',
  jsonc: 'jsonc', json5: 'jsonc',
  rb: 'ruby', rake: 'ruby', gemspec: 'ruby', ru: 'ruby', jbuilder: 'ruby',
  erb: 'erb',
  haml: 'haml',
  css: 'css',
  scss: 'scss',
  html: 'html', htm: 'html',
  md: 'markdown', mdx: 'markdown',
  yml: 'yaml', yaml: 'yaml',
  sh: 'shellscript', bash: 'shellscript', zsh: 'shellscript',
  sql: 'sql',
  graphql: 'graphql', gql: 'graphql',
  toml: 'toml',
  xml: 'xml', svg: 'xml', plist: 'xml',
  py: 'python',
  go: 'go',
  rs: 'rust',
  diff: 'diff', patch: 'diff',
  ini: 'ini', cfg: 'ini', conf: 'ini',
}

const BY_NAME: Record<string, string> = {
  Gemfile: 'ruby', Rakefile: 'ruby', Guardfile: 'ruby', Brewfile: 'ruby', Podfile: 'ruby', '.irbrc': 'ruby',
  Dockerfile: 'dockerfile',
  '.zshrc': 'shellscript', '.bashrc': 'shellscript', '.profile': 'shellscript', '.envrc': 'shellscript',
  '.tool-versions': 'ini', '.editorconfig': 'ini', '.gitconfig': 'ini',
}

/** Shiki language for a file path, or null for plain text. */
export function langFor(path: string): string | null {
  const name = path.split('/').pop() ?? path
  if (BY_NAME[name]) return BY_NAME[name]
  if (/^\.env(\.|$)/.test(name)) return 'dotenv'
  if (/^Dockerfile\./.test(name)) return 'dockerfile'
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  return BY_EXT[ext] ?? null
}

/** v133: Shiki language for a markdown code fence's info (`ts`, `typescript`, `bash`…), or null for plain text. */
export function langForFence(info: string): string | null {
  const name = info.trim().split(/\s/)[0]!.toLowerCase()
  if (!name) return null
  if (LANGS[name]) return name
  return BY_EXT[name] ?? FENCE_ALIASES[name] ?? null
}

const FENCE_ALIASES: Record<string, string> = { shell: 'shellscript', console: 'shellscript', docker: 'dockerfile' }

let highlighter: Promise<HighlighterCore> | null = null
const loaded = new Map<string, Promise<void>>()

function getHighlighter(): Promise<HighlighterCore> {
  highlighter ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
    ])
    return createHighlighterCore({
      themes: [import('shiki/themes/github-light.mjs')],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    })
  })()
  return highlighter
}

/**
 * `text` as Shiki's HTML (`<pre class="shiki"><code><span class="line">…`, all text escaped), or null
 * when it is plain text or too big to highlight without freezing the UI.
 */
export async function highlight(text: string, lang: string | null): Promise<string | null> {
  if (!lang || !LANGS[lang]) return null
  if (text.length > HIGHLIGHT_MAX_CHARS || text.split('\n').length > HIGHLIGHT_MAX_LINES) return null
  const h = await withLang(lang)
  return h.codeToHtml(text, { lang, theme: THEME })
}

/** The highlighter, once `lang` is loaded in it */
async function withLang(lang: string): Promise<HighlighterCore> {
  const h = await getHighlighter()
  if (!loaded.has(lang))
    loaded.set(
      lang,
      h.loadLanguage(LANGS[lang]!()).catch((e: unknown) => {
        loaded.delete(lang) // retried next time instead of failing forever
        throw e
      }),
    )
  await loaded.get(lang)
  return h
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * `text` highlighted line by line: one HTML string of coloured spans per line (all text escaped), for the
 * diff viewer, which interleaves lines of two versions. Null when plain text or too big, like `highlight`.
 */
export async function highlightLines(text: string, lang: string | null): Promise<string[] | null> {
  if (!lang || !LANGS[lang]) return null
  if (text.length > HIGHLIGHT_MAX_CHARS || text.split('\n').length > HIGHLIGHT_MAX_LINES) return null
  const h = await withLang(lang)
  const { tokens } = h.codeToTokens(text, { lang, theme: THEME })
  return tokens.map((line) =>
    line
      .map((t) => {
        const style = [t.color ? `color:${t.color}` : '', t.fontStyle && t.fontStyle & 1 ? 'font-style:italic' : '']
          .filter(Boolean)
          .join(';')
        return style ? `<span style="${style}">${escapeHtml(t.content)}</span>` : escapeHtml(t.content)
      })
      .join(''),
  )
}
