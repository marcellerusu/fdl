// What every page of the reference is made of.

import { readFileSync } from 'node:fs'

/** The page of a folder in `spec/`: its files, in sections. */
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

export const link = (id: string, text = id.split('/').at(-1)!) => `<a href="${id.split('/')[0]}.html#${encodeURIComponent(id)}">${escape(text)}</a>`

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

const shell = (title: string, nav: string, main: string) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)}</title>
<style>
${readFileSync(new URL('./style.css', import.meta.url), 'utf8')}</style>
<nav>
${nav}
</nav>
<main>
${main}
</main>
<script>
${readFileSync(new URL('./comments.js', import.meta.url), 'utf8')}</script>
</html>
`

const contents = ({ name, files }: Page) =>
  files
    .map((file) => `<h2>${escape(file.name)}</h2>\n<ul>\n${file.sections.map(({ title }) => `<li>${link(sectionId(name, file.name, title), title)}</li>`).join('\n')}\n</ul>`)
    .join('\n')

const body = ({ name, files }: Page, usedBy: Map<string, string[]>) =>
  files
    .map((file) => {
      const sections = file.sections.map(({ title, cases }) => `<h3 id="${escape(sectionId(name, file.name, title))}">${escape(title)}</h3>\n${cases.map((it) => article(it, usedBy.get(it.id) ?? [])).join('\n')}`)
      return `<h2>${escape(file.name)}</h2>\n${sections.join('\n')}`
    })
    .join('\n')

/** The reference: what's in each of its files. */
export const reference = (pages: Page[]): Record<string, string> => {
  const links = (at?: Page) => ['<a href="index.html">fdl</a>', ...pages.map((page) => `<a href="${page.name}.html"${page === at ? ' aria-current="page"' : ''}>${page.name}</a>`)].join('\n')
  const usedBy = new Map<string, string[]>()
  for (const { id, uses = [] } of pages.flatMap(({ files }) => files.flatMap(({ sections }) => sections.flatMap(({ cases }) => cases))))
    for (const it of uses) usedBy.set(it, [...(usedBy.get(it) ?? []), id])
  return {
    'index.html': shell('fdl', links(), pages.map((page) => `<h1><a href="${page.name}.html">${page.name}</a></h1>\n${contents(page)}`).join('\n')),
    ...Object.fromEntries(pages.map((page) => [`${page.name}.html`, shell(`${page.name} · fdl`, `${links(page)}\n${contents(page)}`, `<h1>${page.name}</h1>\n${body(page, usedBy)}`)])),
  }
}
