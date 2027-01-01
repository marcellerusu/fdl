// Shows the reference, and keeps the comments on its cases in a file.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, watch, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { changesIn, type Reviews } from './changes.ts'
import type { Case } from './html.ts'

/** By the id of the case they're on, oldest first. `at` is when, and tells them apart. */
export type Comments = Record<string, { by: 'user' | 'claude'; at: string; text: string }[]>

const bodyOf = async (req: IncomingMessage) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return JSON.parse(Buffer.concat(chunks).toString())
}

/** What's compared, for the changes: the cases before and now, and the code that changed. `file` is where reviews are kept. */
export type Compared = { before: () => Promise<Case[]>; now: () => Case[]; code: () => Promise<string[]>; file: URL; folders?: URL[] }

export const serve = (build: () => Record<string, string>, file: URL, compared?: Compared) => {
  // read each time: it's edited by hand too
  const read = (): Comments => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {})
  const write = (comments: Comments) => writeFileSync(file, `${JSON.stringify(comments, null, 2)}\n`)
  const add = (comments: Comments, id: string, text: string) => (comments[id] = [...(comments[id] ?? []), { by: 'user', at: new Date().toISOString(), text }])
  const reviews = (): Reviews => (compared && existsSync(compared.file) ? JSON.parse(readFileSync(compared.file, 'utf8')) : {})

  // another site open in the browser can send requests here too, and what's written is read by an agent
  const isOurs = ({ headers: { origin, host } }: IncomingMessage) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin ?? '') && origin === `http://${host}`

  const answer = async (req: IncomingMessage): Promise<[status: number, type: string, body: string]> => {
    const path = new URL(req.url!, 'http://localhost').pathname.slice(1) || 'index.html'
    if (path === 'comments') {
      if (req.method !== 'GET') {
        if (!isOurs(req)) return [403, 'text/plain', 'only from the reference']
        const { id, text, at } = await bodyOf(req)
        const comments = read()
        const its = comments[id] ?? []
        if (req.method === 'POST') add(comments, id, text)
        // one comment, or without `at` the whole thread
        else if (req.method === 'DELETE') comments[id] = at === undefined ? [] : its.filter((comment) => comment.at !== at)
        else return [405, 'text/plain', 'GET, POST or DELETE']
        if (!comments[id].length) delete comments[id]
        write(comments)
      }
      return [200, 'application/json', JSON.stringify(read())]
    }
    if (compared && path === 'waiting') {
      const [before, code] = await Promise.all([compared.before(), compared.code()])
      return [200, 'application/json', JSON.stringify({ changes: changesIn(before, compared.now(), reviews()), code })]
    }
    if (compared && path === 'review' && req.method === 'POST') {
      if (!isOurs(req)) return [403, 'text/plain', 'only from the reference']
      const { id, hash, is, text } = await bodyOf(req)
      if (is !== 'approved' && !(is === 'rejected' && text?.trim())) return [400, 'text/plain', 'approved, or rejected with a reason']
      // the reason is a comment like any other, so it's read and answered like one
      if (is === 'rejected') {
        const comments = read()
        add(comments, id, `Rejected: ${text.trim()}`)
        write(comments)
      }
      writeFileSync(compared.file, `${JSON.stringify({ ...reviews(), [id]: { hash, is } }, null, 2)}\n`)
      return [200, 'application/json', '{}']
    }
    const pages = build()
    return Object.hasOwn(pages, path) ? [200, 'text/html', pages[path]] : [404, 'text/plain', 'not found']
  }

  // Who is told of changes. The pages only change with the source, and that starts this again (`tsx watch`): a page that
  // connects again finds out if it's still the same. Comments change while it runs.
  const open = new Set<ServerResponse>()
  const follow = (page: string, res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    res.write(`event: page\ndata: ${createHash('sha256').update(build()[page] ?? '').digest('hex')}\n\n`)
    open.add(res)
    res.on('close', () => open.delete(res))
  }
  const soon: Record<string, NodeJS.Timeout> = {}
  const tell = (event: string) => {
    clearTimeout(soon[event])
    soon[event] = setTimeout(() => open.forEach((res) => res.write(`event: ${event}\ndata:\n\n`)), 50)
  }
  const nameOf = (file: URL) => basename(fileURLToPath(file))
  // its folder, since an editor can replace the file
  const watchers = [
    watch(new URL('.', file), (_, name) => {
      if (name === nameOf(file)) tell('comments')
      if (compared && name === nameOf(compared.file)) tell('changes')
    }),
    ...(compared?.folders ?? []).map((folder) => watch(folder, { recursive: true }, () => tell('changes'))),
  ]

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    if (url.pathname === '/changes') return follow(url.searchParams.get('page') || 'index.html', res)
    const [status, type, body] = await answer(req).catch((e): [number, string, string] => [500, 'text/plain', String(e)])
    res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(body)
  })
  return server.on('close', () => watchers.forEach((it) => it.close()))
}
