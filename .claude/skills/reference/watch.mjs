// Prints the user's comments that claude hasn't replied to, then new ones as they come: node watch.mjs [--once]

import { existsSync, readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const file = new URL('../../../spec/comments.json', import.meta.url)
const once = process.argv.includes('--once')
const printed = new Set()
let failures = 0

const unanswered = () => {
  const comments = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  return Object.entries(comments)
    .flatMap(([id, its]) => its.slice(its.findLastIndex(({ by }) => by === 'claude') + 1).map((comment) => ({ id, ...comment })))
    .sort((a, b) => a.at.localeCompare(b.at))
}

while (true) {
  try {
    for (const { id, at, text } of unanswered()) {
      const key = `${id} ${at}`
      if (!printed.has(key)) console.log(`${id}: ${text}`)
      printed.add(key)
    }
    failures = 0
  } catch (e) {
    // it can be read halfway through a write, so only say so if it stays that way
    if (once) throw e
    if (++failures === 5) console.log(`can't read spec/comments.json: ${e.message}`)
  }
  if (once) break
  await sleep(1000)
}
