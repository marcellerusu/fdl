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
import { changesIn, hashOf, lastCommit } from '../spec/reference/changes.ts'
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

test('a case about any syntax has a hole, and an example of each kind', () => {
  const { body } = engine().files.flatMap(({ sections }) => sections.flatMap(({ cases }) => cases)).find(({ id }) => id === 'engine/conditions/some')!
  const text = unescape(body.replace(/<[^>]*>/g, ''))
  assert.match(text, /assert some\(⟨pattern⟩\)/)
  assert.match(text, /HTML that fits ⟨pattern⟩/)
  for (const kind of ['element_patterns%2Ftagged', 'element_patterns%2FattrPattern', 'joins%2For']) assert.match(body, new RegExp(`${kind}">\\w+</a></dt><dd>`))
})

test('the syntax a spec uses', () =>
  assert.deepEqual(
    syntaxOf('behaviour b(x: nat, y: Digit) { right click <p /> click <b class="a" id="b" /> assert some(<i />) and len(c(x: 1 | 2 | 3)) == 1 }').map((id) => id.replace('syntax/', '')),
    ['behaviour/behaviour', 'binds/bind', 'behaviour/rightClick', 'element_patterns/tagged', 'behaviour/click', 'element_patterns/attrSeveral', 'invariant/assertAnd', 'conditions/some', 'conditions/len', 'value_patterns/call', 'joins/orSeveral'],
  ))

test('without a case just like it, the one that has most of it', () =>
  assert.deepEqual(syntaxOf('pattern p is <p id="a">{"b"}</p>').slice(1), ['syntax/element_patterns/attrString']))

test('a list with something in it is more like one that has something too', () =>
  assert.deepEqual(syntaxOf('behaviour b(x: nat) where some(<p>{x}</p>) { click <p /> }')[0], 'syntax/behaviour/behaviourWhere'))

test('only what can go in a hole', () =>
  assert.deepEqual(syntaxOf('text(length: Even(half: 2))', 'valuePattern'), ['syntax/value_patterns/callBuiltin', 'syntax/value_patterns/call']))

test('a name alone, when there is nothing else', () =>
  assert.deepEqual(syntaxOf('nat', 'valuePattern'), ['syntax/value_patterns/builtin']))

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

  test('a whole thread is deleted at once, and no other', async () => {
    const [id, other] = ['syntax/behaviour/click', 'syntax/behaviour/hover']
    for (const text of ['why?', 'and this?']) await send('POST', { id, text })
    await send('POST', { id: other, text: 'why?' })
    await send('DELETE', { id })
    assert.deepEqual(Object.keys(onDisk()), [other])
    await send('DELETE', { id: other })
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

describe('changes', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((name) => ({ id: `syntax/x/${name}`, title: name, body: `<p>${name}</p>` }))
  const edited = { ...b, body: '<p>other</p>' }

  test('a case that is new, different or gone', () =>
    assert.deepEqual(changesIn([a, b], [edited, c], {}), [
      { id: b.id, title: 'b', kind: 'changed', before: b.body, after: edited.body, hash: hashOf(edited.body), review: null },
      { id: c.id, title: 'c', kind: 'added', before: null, after: c.body, hash: hashOf(c.body), review: null },
      { id: a.id, title: 'a', kind: 'removed', before: a.body, after: null, hash: hashOf(null), review: null },
    ]))

  test('what uses a case is not a change to it', () => assert.deepEqual(changesIn([a], [{ ...a, uses: [b.id] }], {}), []))

  test('a review is of one version', () => {
    const reviews = { [b.id]: { hash: hashOf(edited.body), is: 'approved' as const } }
    assert.equal(changesIn([b], [edited], reviews)[0].review, 'approved')
    assert.equal(changesIn([b], [{ ...b, body: '<p>again</p>' }], reviews)[0].review, null)
  })

  test('the cases of the last commit', { timeout: 60_000 }, async () => {
    const ids = (await lastCommit()).map(({ id }) => id)
    assert.ok(ids.includes('syntax/behaviour/click'))
    assert.equal(new Set(ids).size, ids.length)
  })

  describe('reviewed', () => {
    const dir = pathToFileURL(`${mkdtempSync(join(tmpdir(), 'fdl-'))}/`)
    const [comments, reviews] = ['comments.json', 'reviews.json'].map((name) => new URL(name, dir))
    const server = serve(build, comments, { before: async () => [b], now: () => [edited], code: async () => ['src/dom.ts'], file: reviews })
    let at: string
    before(() => new Promise<void>((done) => server.listen(0, '127.0.0.1', done)).then(() => void (at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`)))
    after(() => {
      server.close()
      server.closeAllConnections()
    })
    const waiting = async () => (await fetch(`${at}/waiting`)).json()
    const review = (body: unknown, origin = at) => fetch(`${at}/review`, { method: 'POST', headers: { origin }, body: JSON.stringify(body) })
    const its = { id: b.id, hash: hashOf(edited.body) }

    test('what is waiting, with the code that changed', async () => {
      const { changes, code } = await waiting()
      assert.deepEqual(changes, changesIn([b], [edited], {}))
      assert.deepEqual(code, ['src/dom.ts'])
    })

    test('another site cannot approve', async () => {
      assert.equal((await review({ ...its, is: 'approved' }, 'https://example.com')).status, 403)
      assert.equal((await waiting()).changes[0].review, null)
    })

    test('a rejection needs a reason, which is a comment on the case', async () => {
      assert.equal((await review({ ...its, is: 'rejected', text: ' ' })).status, 400)
      assert.equal((await waiting()).changes[0].review, null)
      await review({ ...its, is: 'rejected', text: 'too strict' })
      assert.equal((await waiting()).changes[0].review, 'rejected')
      const [comment] = JSON.parse(readFileSync(comments, 'utf8'))[b.id]
      assert.deepEqual(comment, { by: 'user', at: comment.at, text: 'Rejected: too strict' })
    })

    test('approved after all', async () => {
      await review({ ...its, is: 'approved' })
      assert.equal((await waiting()).changes[0].review, 'approved')
    })
  })
})
