// Prints what changed since the last commit and isn't approved, as the reference shows it: node waiting.mjs

const res = await fetch('http://localhost:4004/waiting')
if (!res.ok) throw new Error(await res.text())
const { changes } = await res.json()
const open = changes.filter(({ review }) => review !== 'approved')
for (const { id, kind, review } of open) console.log(`${review ?? 'waiting'}: ${id} (${kind})`)
console.log(`${open.length} not approved, ${changes.length - open.length} approved`)
