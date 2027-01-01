// The reference made from the cases: its links, and the comments on them.

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { page as engine } from '../spec/engine/reference.ts'
import { page as mistakes } from '../spec/mistakes/reference.ts'
import { page as patterns } from '../spec/patterns/reference.ts'
import { reference } from '../spec/reference/html.ts'
import { serve } from '../spec/reference/serve.ts'
import { page as report } from '../spec/report/reference.ts'
import { page as syntax, syntaxOf } from '../spec/syntax/reference.ts'

const build = () => reference([syntax(), patterns(), mistakes(), engine(), report()])
const unescape = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
const all = (html: string, what: RegExp) => [...html.matchAll(what)].map(([, it]) => unescape(it))

describe('pages', () => {
  test('the same cases give the same pages', () => assert.deepEqual(build(), build()))

  test('each file has its own page, and the page of a folder has no cases', () => {
    const pages = build()
    for (const page of [syntax(), patterns(), mistakes(), engine(), report()]) {
      assert.deepEqual(all(pages[`${page.name}.html`], /data-case="([^"]*)"/g), [])
      for (const { name, sections } of page.files)
        assert.deepEqual(all(pages[`${page.name}-${name}.html`], /data-case="([^"]*)"/g), sections.flatMap(({ cases }) => cases.map(({ id }) => id)))
    }
  })

  test('each link goes to one thing', () => {
    const pages = build()
    for (const [from, html] of Object.entries(pages))
      for (const href of all(html, /href="([^"]*)"/g)) {
        const [page, id] = href.split('#')
        assert.ok(Object.hasOwn(pages, page), `${from}: ${href}`)
        if (id) assert.equal(all(pages[page], /\bid="([^"]*)"/g).filter((it) => it === decodeURIComponent(id)).length, 1, `${from}: ${href}`)
      }
  })
})

test('the syntax a spec uses', () =>
  assert.deepEqual(
    syntaxOf('behaviour b(x: nat, y: Digit) { right click <p /> click <b class="a" id="b" /> assert some(<i />) and len(c(x: 1 | 2 | 3)) == 1 }').map((id) => id.replace('syntax/', '')),
    ['behaviour/behaviour', 'binds/builtin', 'binds/named', 'behaviour/rightClick', 'patterns/tagged', 'behaviour/click', 'patterns/attrSeveral', 'invariant/assertAnd', 'conditions/some', 'conditions/len', 'patterns/callOr', 'patterns/or'],
  ))

test('without a case just like it, the one that has most of it', () =>
  assert.deepEqual(syntaxOf('pattern p is <p id="a">{"b"}</p>').slice(1), ['syntax/patterns/attrString']))

test('a list with something in it is more like one that has something too', () =>
  assert.deepEqual(syntaxOf('behaviour b(x: nat) where some(<p>{x}</p>) { click <p /> }')[0], 'syntax/behaviour/behaviourWhere'))

test('only what can go in a hole', () =>
  assert.deepEqual(syntaxOf('x: text(length: Even(half: 2))', 'bind')[0], 'syntax/binds/limitPattern'))

describe('comments', () => {
  const file = pathToFileURL(join(mkdtempSync(join(tmpdir(), 'fdl-')), 'comments.json'))
  const server = serve(build, file)
  let at: string
  before(() => new Promise<void>((done) => server.listen(0, '127.0.0.1', done)).then(() => void (at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`)))
  after(() => {
    server.close()
    server.closeAllConnections()
  })
  const send = (method: string, body: unknown, origin = at) => fetch(`${at}/comments`, { method, headers: { origin }, body: JSON.stringify(body) })
  const onDisk = () => JSON.parse(readFileSync(file, 'utf8'))

  test('one is kept in the file until it is deleted', async () => {
    const id = 'syntax/behaviour/click'
    await send('POST', { id, text: 'why?' })
    const [comment] = onDisk()[id]
    assert.deepEqual(comment, { by: 'user', at: comment.at, text: 'why?' })
    await send('DELETE', { id, at: comment.at })
    assert.deepEqual(onDisk(), {})
  })

  test('a page is told when the file changes', { timeout: 10_000 }, async () => {
    const stream = (await fetch(`${at}/changes?page=engine-elements.html`)).body!.pipeThrough(new TextDecoderStream())
    let told = ''
    let changed = false
    for await (const text of stream) {
      told += text
      // (one can also come from the test before)
      if (changed && told.includes('event: comments')) break
      if (!changed && told.includes('event: page')) {
        told = ''
        changed = true
        writeFileSync(file, '{}\n')
      }
    }
  })

  test('another site cannot write one', async () => {
    const before = onDisk()
    assert.equal((await send('POST', { id: 'x', text: 'x' }, 'https://example.com')).status, 403)
    assert.deepEqual(onDisk(), before)
  })
})
