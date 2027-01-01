// What every page of the reference is made of.

import { readFileSync } from 'node:fs'

/** A folder in `spec/`: its files, in sections. It has a page that lists them, and each of them has its own. */
export type Page = { name: string; files: { name: string; sections: Section[] }[] }
export type Section = { title: string; cases: Case[] }
/** `id` says where it is, `syntax/behaviour/click`: it's what links go to, and what comments are about. `uses` has the ids of others. */
export type Case = { id: string; title: string; body: string; uses?: string[] }

/** The names a file exports, by section. Their order is only in its source: a module's exports are in alphabetical order. */
export const namesIn = (source: URL) => {
  const all: { title: string; names: string[] }[] = []
  for (const [, title, name] of readFileSync(source, 'utf8').matchAll(/^(?:\/\/ ---- (.+?) -+|export const (\w+).*)$/gm)) {
    if (title || !all.length) all.push({ title: title ?? '', names: [] })
    if (name) all.at(-1)!.names.push(name)
  }
  return all
}

/** The page of a folder, from what its files export. `casesOf` has the cases in one export. */
export const pageOf = <T>(name: string, files: Record<string, Record<string, T>>, casesOf: (id: string, name: string, x: T) => Case[]): Page => ({
  name,
  files: Object.entries(files).map(([file, exports]) => ({
    name: file,
    sections: namesIn(new URL(`../${name}/${file}.ts`, import.meta.url))
      .map(({ title, names }) => ({ title, cases: names.flatMap((it) => casesOf(`${name}/${file}/${it}`, it, exports[it])) }))
      .filter(({ cases }) => cases.length),
  })),
})

export const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

export const code = (text: string) => `<code>${escape(text)}</code>`

/** The page a file is on. They're all in one folder, so the same links work from each. */
const fileOf = (page: string, file: string) => `${page}-${file}.html`

/** To a case, or a section: both start with the folder and the file. */
export const link = (id: string, text = id.split('/').at(-1)!) => {
  const [, page, file] = id.match(/^([^/]+)\/([^/:]+)/)!
  return `<a href="${fileOf(page, file)}#${encodeURIComponent(id)}">${escape(text)}</a>`
}

/** Things next to each other, each with its name on top. They're HTML already. */
export const sides = (of: Record<string, string>) =>
  `<div class="sides">${Object.entries(of).map(([name, html]) => `<div><span>${escape(name)}</span><pre>${html}</pre></div>`).join('\n')}</div>`

/** A case, with what it uses, and what uses it on each of the other pages. */
const article = ({ id, title, body, uses = [] }: Case, usedBy: string[]) => {
  const pages = [...new Set(usedBy.map((id) => id.split('/')[0]))]
  const users = pages.map((page) => {
    const its = usedBy.filter((id) => id.startsWith(`${page}/`))
    return `<details><summary>used in ${its.length} ${page} case${its.length === 1 ? '' : 's'}</summary>${its.map((id) => link(id)).join(' ')}</details>`
  })
  return `<article id="${escape(id)}" data-case="${escape(id)}">
<h4>${link(id, title)}</h4>
${[body, ...(uses.length ? [`<p class="uses">uses ${uses.map((id) => link(id)).join(' ')}</p>`] : []), ...users].join('\n')}
</article>`
}

const sectionId = (page: string, file: string, title: string) => `${page}/${file}: ${title}`

/** `of` is where the ids of its cases start, so that comments on ones that are gone are still shown. */
const shell = (title: string, nav: string, main: string, of = '') => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)}</title>
<style>
${readFileSync(new URL('./style.css', import.meta.url), 'utf8')}</style>
<nav>
${nav}
</nav>
<main data-of="${escape(of)}">
${main}
</main>
<script>
${['changes.js', 'comments.js'].map((name) => readFileSync(new URL(name, import.meta.url), 'utf8')).join('\n')}</script>
</html>
`

type File = Page['files'][number]

const sectionsOf = (page: Page, file: File) => `<ul>\n${file.sections.map(({ title }) => `<li>${link(sectionId(page.name, file.name, title), title)}</li>`).join('\n')}\n</ul>`

/** The files of a folder, with the sections of those that are `open`. */
const contents = (page: Page, open: (file: File) => boolean, at?: File) =>
  page.files
    .map((file) => {
      const name = `<h2><a href="${fileOf(page.name, file.name)}" data-file="${page.name}/${file.name}/"${file === at ? ' aria-current="page"' : ''}>${escape(file.name)}</a></h2>`
      return open(file) ? `${name}\n${sectionsOf(page, file)}` : name
    })
    .join('\n')

const body = (page: Page, file: File, usedBy: Map<string, string[]>) =>
  file.sections
    .map(({ title, cases }) => `<h3 id="${escape(sectionId(page.name, file.name, title))}">${escape(title)}</h3>\n${cases.map((it) => article(it, usedBy.get(it.id) ?? [])).join('\n')}`)
    .join('\n')

/** Where changes.js shows what's different since the last commit. Only for when it's served: there's nothing in it otherwise. */
export const changesPage = (pages: Page[]) =>
  shell('changes · fdl', ['<a href="index.html">fdl</a>', ...pages.map(({ name }) => `<a href="${name}.html" data-folder="${name}/">${name}</a>`)].join('\n'), '<h1>changes</h1>\n<div data-changes></div>')

/** The reference: what's in each of its files. */
export const reference = (pages: Page[]): Record<string, string> => {
  const links = (at?: Page) => ['<a href="index.html">fdl</a>', ...pages.map((page) => `<a href="${page.name}.html" data-folder="${page.name}/"${page === at ? ' aria-current="true"' : ''}>${page.name}</a>`)].join('\n')
  const usedBy = new Map<string, string[]>()
  for (const { id, uses = [] } of pages.flatMap(({ files }) => files.flatMap(({ sections }) => sections.flatMap(({ cases }) => cases))))
    for (const it of uses) usedBy.set(it, [...(usedBy.get(it) ?? []), id])
  const all = () => true
  return {
    'index.html': shell('fdl', links(), pages.map((page) => `<h1><a href="${page.name}.html">${page.name}</a></h1>\n${contents(page, all)}`).join('\n')),
    ...Object.fromEntries(
      pages.flatMap((page) => [
        [`${page.name}.html`, shell(`${page.name} · fdl`, `${links(page)}\n${contents(page, () => false)}`, `<h1>${page.name}</h1>\n${contents(page, all)}`, `${page.name}/`)],
        ...page.files.map((file) => [
          fileOf(page.name, file.name),
          shell(`${page.name}/${file.name} · fdl`, `${links(page)}\n${contents(page, (it) => it === file, file)}`, `<h1>${page.name}/${escape(file.name)}</h1>\n${body(page, file, usedBy)}`, `${page.name}/${file.name}/`),
        ]),
      ]),
    ),
  }
}
