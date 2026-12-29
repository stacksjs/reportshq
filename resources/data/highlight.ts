/**
 * Server-side highlighters for the homepage's terminal and list panels.
 *
 * The homepage animates its panels with CSS alone: every line is fully
 * rendered on the first frame and revealed with `clip-path` plus `steps()`.
 * That only works if the colouring happens here, on the server, because
 * slicing an HTML string in the browser while it types would split tags.
 *
 * These are lexers for display, one line at a time, not parsers. What they
 * must never do is mangle input, so each one escapes first and then wraps
 * tokens in `<span class="tok-*">`, which resources/data/home-css.ts colours
 * from the `--stx-syntax-*` variables.
 */

/** Escape only what can open a tag or an entity. Quotes stay literal so strings still match. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** The binaries a homepage command can start with. */
const BINARIES = ['curl', 'bun', 'bunx', 'buddy', 'composer', 'php', 'gh', 'git']

const CLI_TOKEN = new RegExp([
  '(#[^\\n]*$)', // trailing shell comment
  '(\'(?:[^\'\\\\]|\\\\.)*\'?|"(?:[^"\\\\]|\\\\.)*")', // quoted string, or the open half of one that runs on
  '(https?:\\/\\/[^\\s]+)', // url
  '(\\$[A-Z_][A-Z0-9_]*)', // environment variable
  '((?<![\\w-])--?[a-zA-Z][a-zA-Z0-9-]*(?:=[^\\s]+)?)', // flags
  `\\b(${BINARIES.join('|')})\\b`,
].join('|'), 'gm')

/**
 * Shell commands. A quoted string or a URL wins over anything inside it, so
 * a flag-looking word in a header value is not coloured.
 */
export function highlightCli(command: string): string {
  return escapeHtml(command).replace(
    CLI_TOKEN,
    (match, comment, string, url, env, flag, bin) => {
      if (comment)
        return `<span class="tok-com">${comment}</span>`
      if (string || url)
        return `<span class="tok-str">${match}</span>`
      if (env)
        return `<span class="tok-num">${env}</span>`
      if (flag)
        return `<span class="tok-flag">${flag}</span>`
      if (bin)
        return `<span class="tok-cmd">${bin}</span>`
      return match
    },
  )
}

/** A command as typed at a prompt: a muted `$`, then the command. */
export function highlightPrompt(command: string): string {
  return `<span class="tok-prompt">$</span> ${highlightCli(command)}`
}

const JSON_TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?\b)/g

/** One line of JSON, or the tail of a JSON string that runs on from the line above. Keys read as properties. */
export function highlightJson(line: string): string {
  return escapeHtml(line).replace(JSON_TOKEN, (match, string, colon, constant, num) => {
    if (string)
      return colon ? `<span class="tok-prop">${string}</span>${colon}` : `<span class="tok-str">${string}</span>`
    if (constant)
      return `<span class="tok-bool">${constant}</span>`
    if (num)
      return `<span class="tok-num">${num}</span>`
    return match
  })
}

const TS_KEYWORDS = ['import', 'from', 'export', 'default', 'const', 'await', 'async', 'return', 'new', 'if', 'throw']

const TS_TOKEN = new RegExp([
  '(\\/\\/.*$)', // line comment
  '(\'(?:[^\'\\\\]|\\\\.)*\'|"(?:[^"\\\\]|\\\\.)*"|`(?:[^`\\\\]|\\\\.)*`)', // string
  `\\b(${TS_KEYWORDS.join('|')})\\b`,
  '\\b(true|false|null|undefined)\\b',
  '\\b(\\d+(?:\\.\\d+)?)\\b',
  '([A-Za-z_$][\\w$]*)(?=\\s*\\??\\.?\\()', // a call
  '([A-Za-z_$][\\w$]*)(?=\\s*:)', // an object key
].join('|'), 'gm')

/** One line of TypeScript or JavaScript. */
export function highlightTs(line: string): string {
  return escapeHtml(line).replace(
    TS_TOKEN,
    (match, comment, string, keyword, constant, num, call, key) => {
      if (comment)
        return `<span class="tok-com">${comment}</span>`
      if (string)
        return `<span class="tok-str">${string}</span>`
      if (keyword)
        return `<span class="tok-cmd">${keyword}</span>`
      if (constant)
        return `<span class="tok-bool">${constant}</span>`
      if (num)
        return `<span class="tok-num">${num}</span>`
      if (call)
        return `<span class="tok-fn">${call}</span>`
      if (key)
        return `<span class="tok-prop">${key}</span>`
      return match
    },
  )
}

const PHP_KEYWORDS = ['return', 'use', 'function', 'fn', 'new', 'class', 'public']

const PHP_TOKEN = new RegExp([
  '(\\/\\/.*$|#.*$)', // line comment
  '(\'(?:[^\'\\\\]|\\\\.)*\'|"(?:[^"\\\\]|\\\\.)*")', // string
  '(\\$[A-Za-z_]\\w*)', // a variable
  `\\b(${PHP_KEYWORDS.join('|')})\\b`,
  '\\b([A-Z]\\w*)(?=::)', // a class before ::
  '([A-Za-z_]\\w*)(?=\\s*\\()', // a call
].join('|'), 'gm')

/** One line of PHP. Variables keep their `$`; a class before `::` reads as a type. */
export function highlightPhp(line: string): string {
  return escapeHtml(line).replace(
    PHP_TOKEN,
    (match, comment, string, variable, keyword, type, call) => {
      if (comment)
        return `<span class="tok-com">${comment}</span>`
      if (string)
        return `<span class="tok-str">${string}</span>`
      if (variable)
        return `<span class="tok-prop">${variable}</span>`
      if (keyword)
        return `<span class="tok-cmd">${keyword}</span>`
      if (type)
        return `<span class="tok-flag">${type}</span>`
      if (call)
        return `<span class="tok-fn">${call}</span>`
      return match
    },
  )
}

/** The tone a row carries, which picks its badge colour. */
export type RowTone = 'ok' | 'info' | 'warn' | 'accent' | 'muted'

export interface RowLine {
  /** A short verb or label, such as `BLOCK` or `CSV`. */
  lead: string
  /** What it acted on. */
  target: string
  /** A status, a count or a short verdict. */
  result: string
  /** A detail, or empty. */
  tail: string
  tone: RowTone
}

/**
 * One row of a list panel: lead, target, result badge and a short tail.
 * Each part is escaped on its own, so a title can carry any character.
 */
export function highlightRow(line: RowLine): string {
  return `<span class="row-lead">${escapeHtml(line.lead)}</span>`
    + `<span class="row-target">${escapeHtml(line.target)}</span>`
    + `<span class="row-badge row-badge--${line.tone}">${escapeHtml(line.result)}</span>`
    + `<span class="row-tail">${escapeHtml(line.tail)}</span>`
}

/** The visible text of a highlighted line, for character budgets and tests. */
export function visibleText(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
