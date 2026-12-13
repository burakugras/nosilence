// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Finds words on the screens that are not translated (ADR 0084): JSX text,
 * prose in JSX attributes (title, aria-label, label, placeholder…) and prose
 * in string literals and templates. `node scripts/i18n-scan.mjs [paths…]`
 * prints them as JSON lines; `--check` fails if any are left.
 * A line that is not for people (a CSS value, a log) carries `// i18n-ignore`.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parseAst } from 'rolldown/parseAst'

const ROOT = new URL('../src/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
const SKIP_DIRS = new Set(['i18n'])
const CODE_ATTRS = new Set([
  'className',
  'type',
  'name',
  'id',
  'href',
  'to',
  'role',
  'autoComplete',
  'rel',
  'target',
  'method',
  'key',
  'lang',
  'kind',
  'size',
  'variant',
  'icon',
  'as',
  'inputMode',
  'pattern',
  'accept',
  'htmlFor',
  'src',
  'd',
  'viewBox',
  'fill',
  'stroke',
  'xmlns',
  'section',
  'value',
  'dir',
  'mode',
  'tone',
  'side',
  'align',
  'scope',
  'tabIndex',
  'loading',
  'decoding',
  'preload',
  'crossOrigin',
  'referrerPolicy',
  'sandbox',
  'allow',
  'encType',
  'form',
  'list',
  'step',
  'min',
  'max',
  'wrap',
  'spellCheck',
  'autoCapitalize',
  'enterKeyHint',
  'shape',
  'position',
])
const READ_ARIA = new Set([
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'aria-roledescription',
  'aria-placeholder',
])
// Not prose: the crypto labels ("nosilence message v1|…", ADR 0084 keeps them
// as they are) and key names.
const NOT_PROSE =
  /^nosilence [a-z{} ]+v\d|^(Ctrl|Alt|Shift|Meta|Control|Esc|Escape|Enter|Arrow(Up|Down|Left|Right)|Mouse\d)$/
const prose = (s) =>
  !NOT_PROSE.test(s.trim()) &&
  /[A-Za-z]{2,}/.test(s) &&
  (/\s/.test(s.trim()) || /^[A-Z][a-z]/.test(s.trim()))

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(name)) files(path, out)
    } else if (
      /\.(tsx?)$/.test(name) &&
      !/\.(test|d)\.tsx?$/.test(name) &&
      name !== 'test-setup.ts'
    )
      out.push(path)
  }
  return out
}

export function scan(path) {
  const source = readFileSync(path, 'utf8')
  const ast = parseAst(source, { lang: path.endsWith('x') ? 'tsx' : 'ts' })
  const lines = source.split('\n')
  const lineOf = (pos) => source.slice(0, pos).split('\n').length
  const ignored = (pos) => /i18n-ignore/.test(lines[lineOf(pos) - 1] ?? '')
  const found = []
  const add = (node, kind, text, extra = {}) => {
    if (ignored(node.start)) return
    found.push({
      file: relative(ROOT, path).replace(/\\/g, '/'),
      line: lineOf(node.start),
      start: node.start,
      end: node.end,
      kind,
      text,
      ...extra,
    })
  }

  function visit(node, parent, key, stack) {
    if (!node || typeof node.type !== 'string') return
    // Not for people: imports, types, logs, errors for developers, comparisons, object keys.
    if (
      /^(Import|Export(All|Named)?Declaration$)|^TS/.test(node.type) &&
      node.type !== 'ExportNamedDeclaration' &&
      node.type !== 'ExportDefaultDeclaration'
    ) {
      if (
        node.type.startsWith('TS') &&
        !['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'].includes(node.type)
      )
        return
      if (node.type.startsWith('Import')) return
    }
    if (node.type === 'CallExpression') {
      const c = node.callee
      if (c.type === 'MemberExpression' && c.object?.name === 'console') return
      if (c.type === 'Identifier' && ['t', 'require', 'useTranslation'].includes(c.name)) return
      if (
        c.type === 'MemberExpression' &&
        [
          'querySelector',
          'querySelectorAll',
          'matchMedia',
          'getItem',
          'setItem',
          'removeItem',
          'addEventListener',
          'removeEventListener',
          'get',
          'has',
          'set',
          'startsWith',
          'endsWith',
          'includes',
          'split',
          'replace',
          'match',
          'test',
          'getPropertyValue',
          'setProperty',
          'createElement',
          'toLocaleString',
          'getAttribute',
          'setAttribute',
        ].includes(c.property?.name)
      )
        return
    }
    if (
      node.type === 'NewExpression' &&
      ['Error', 'TypeError', 'RegExp', 'URL', 'Intl'].includes(node.callee?.name)
    )
      return
    if (node.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(node.operator))
      return
    if (node.type === 'SwitchCase') {
      for (const s of node.consequent) visit(s, node, 'consequent', stack)
      return
    }

    if (node.type === 'JSXText') {
      if (/[A-Za-z]{2,}/.test(node.value))
        add(node, 'jsx-text', node.value.replace(/\s+/g, ' ').trim())
      return
    }
    if (node.type === 'JSXAttribute') {
      const name = node.name?.name
      const words = typeof name === 'string' && (!name.startsWith('aria-') || READ_ARIA.has(name))
      if (!words || CODE_ATTRS.has(name) || name.startsWith('data-')) {
        // Event handlers hold code that may show words (toasts, messages).
        if (/^on[A-Z]/.test(name) && node.value?.type === 'JSXExpressionContainer')
          visit(node.value, node, 'value', stack)
        return
      }
      if (
        node.value?.type === 'Literal' &&
        typeof node.value.value === 'string' &&
        /[A-Za-z]{2,}/.test(node.value.value)
      )
        add(node.value, 'jsx-attr', node.value.value, { attr: name })
      else if (node.value) visit(node.value, node, 'value', stack)
      return
    }
    if (node.type === 'Property' && key === 'properties') {
      // A key is code; its value may be words.
      visit(node.value, node, 'value', stack)
      return
    }
    if (node.type === 'Literal' && typeof node.value === 'string') {
      if (prose(node.value))
        add(node, 'string', node.value, { scope: stack.length ? 'function' : 'module' })
      return
    }
    if (node.type === 'TemplateLiteral') {
      const text = node.quasis.map((q) => q.value.cooked).join('{}')
      // Words in the template itself, or in choices inside it (`n === 1 ? 'mention' : …`).
      const inner = JSON.stringify(node.expressions).match(
        /"type":"Literal","value":"[^"]*[A-Za-z]{2,}[^"]*"/g,
      )
      const parts = node.quasis.map((q) => q.value.cooked)
      // A word beside a value ("${name} chat", "Away for ${t}"), not a path or an id.
      const beside = parts.some(
        (p) => !p.includes('/') && /(^|\s)[A-Za-z]{2,}(\s|$)/.test(p) && /\s/.test(p),
      )
      if ((prose(parts.join('')) && !/^\/|[?&]\w+=$/.test(parts.join(''))) || inner || beside) {
        add(node, 'template', text, { scope: stack.length ? 'function' : 'module' })
        return
      }
    }
    const isFn = /Function/.test(node.type)
    const next = isFn ? [...stack, node] : stack
    for (const [k, v] of Object.entries(node)) {
      if (k === 'type' || k === 'start' || k === 'end') continue
      if (Array.isArray(v)) for (const c of v) visit(c, node, k, next)
      else if (v && typeof v === 'object') visit(v, node, k, next)
    }
  }
  visit(ast, null, null, [])
  return found
}

if (import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/').split('/').pop() ?? '')) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const check = process.argv.includes('--check')
  const targets = (args.length ? args.map((a) => join(ROOT, a)) : [ROOT]).flatMap((p) =>
    statSync(p).isDirectory() ? files(p) : [p],
  )
  const all = targets.flatMap(scan)
  if (check) {
    for (const f of all) console.log(`${f.file}:${f.line} ${f.kind} ${JSON.stringify(f.text)}`)
    console.log(`${all.length} untranslated`)
    process.exit(all.length ? 1 : 0)
  }
  for (const f of all) console.log(JSON.stringify(f))
}
