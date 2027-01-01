// Adds a reply from claude after the other comments on a case: node reply.mjs <id of the case> < text

import { readFileSync, writeFileSync } from 'node:fs'

const file = new URL('../../../spec/comments.json', import.meta.url)
const id = process.argv[2]
const text = readFileSync(0, 'utf8').trim()
if (!id || !text) throw new Error('usage: node reply.mjs <id of the case> < text')

// read last, just before it's written: the user can be commenting too
const comments = JSON.parse(readFileSync(file, 'utf8'))
if (!Object.hasOwn(comments, id)) throw new Error(`no comments on ${id}`)
comments[id].push({ by: 'claude', at: new Date().toISOString(), text })
writeFileSync(file, `${JSON.stringify(comments, null, 2)}\n`)
