// Shows the reference, and keeps the comments on its cases in a file.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, watch, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

/** By the id of the case they're on, oldest first. `at` is when, and tells them apart. */
export type Comments = Record<string, { by: 'user' | 'claude'; at: string; text: string }[]>

const bodyOf = async (req: IncomingMessage) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return JSON.parse(Buffer.concat(chunks).toString())
}

export const serve = (build: () => Record<string, string>, file: URL) => {
  // read each time: it's edited by hand too
  const read = (): Comments => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {})
  const write = (comments: Comments) => writeFileSync(file, `${JSON.stringify(comments, null, 2)}\n`)

  const answer = async (req: IncomingMessage): Promise<[status: number, type: string, body: string]> => {
    const path = new URL(req.url!, 'http://localhost').pathname.slice(1) || 'index.html'
    if (path === 'comments') {
      if (req.method !== 'GET') {
        // another site open in the browser can send requests here too, and what's written is read by an agent
        if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(req.headers.origin ?? '') || req.headers.origin !== `http://${req.headers.host}`) return [403, 'text/plain', 'only from the reference']
        const { id, text, at } = await bodyOf(req)
        const comments = read()
        const its = comments[id] ?? []
        if (req.method === 'POST') comments[id] = [...its, { by: 'user', at: new Date().toISOString(), text }]
        else if (req.method === 'DELETE') comments[id] = its.filter((comment) => comment.at !== at)
        else return [405, 'text/plain', 'GET, POST or DELETE']
        if (!comments[id].length) delete comments[id]
        write(comments)
      }
      return [200, 'application/json', JSON.stringify(read())]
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
  let soon: NodeJS.Timeout | undefined
  // its folder, since an editor can replace the file
  const watcher = watch(new URL('.', file), (_, name) => {
    if (name !== basename(fileURLToPath(file))) return
    clearTimeout(soon)
    soon = setTimeout(() => open.forEach((res) => res.write('event: comments\ndata:\n\n')), 50)
  })

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    if (url.pathname === '/changes') return follow(url.searchParams.get('page') || 'index.html', res)
    const [status, type, body] = await answer(req).catch((e): [number, string, string] => [500, 'text/plain', String(e)])
    res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(body)
  })
  return server.on('close', () => watcher.close())
}
