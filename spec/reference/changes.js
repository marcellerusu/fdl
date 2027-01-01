// What's waiting for the user: a count in the nav of each page, and on changes.html, what it is. Only when the page is served.
{
  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props)
    el.append(...children)
    return el
  }

  const count = make('span', { className: 'count' })
  const link = make('a', { href: 'changes.html' }, 'changes', count)
  const list = document.querySelector('[data-changes]')
  if (list) link.setAttribute('aria-current', 'page')

  const pageOf = (id) => `${id.split('/').slice(0, 2).join('-')}.html#${encodeURIComponent(id)}`

  /** The lines in `el`, or paragraphs outside code: the words of each, with the spaces and signs between them, and the piece of text each is in. */
  const linesIn = (el) => {
    const lines = []
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let last
    while (texts.nextNode()) {
      const node = texts.currentNode
      const block = node.parentElement.closest('pre, p, li, dt, dd, span')
      // (between elements, line breaks are only how the HTML is written, and a value in a list is compared whole)
      if (!block || (!node.data.trim() && block.tagName !== 'PRE') || isValue(node.parentElement)) continue
      if (block !== last) lines.push([])
      last = block
      for (const [text] of node.data.matchAll(/\n|\w+|[^\S\n]+|[^\w\s]/g)) text === '\n' ? lines.push([]) : lines.at(-1).push({ node, text, differs: true })
    }
    return lines
  }
  const isValue = (el) => el.tagName === 'CODE' && !el.closest('li')

  /** Goes through the longest list that `a` and `b` both have in order: `same` gets each pair in it. */
  const align = (a, b, same) => {
    const longest = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) longest[i][j] = a[i] === b[j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1])
    for (let i = 0, j = 0; i < a.length && j < b.length; )
      if (a[i] === b[j]) same(i++, j++)
      else if (longest[i + 1][j] >= longest[i][j + 1]) i++
      else j++
  }

  /** Marks what only one of the sides has: words in the lines that aren't the same, and whole values. */
  const mark = (before, after) => {
    const sides = [before, after].map((el) => ({ el, lines: linesIn(el), values: [...el.querySelectorAll('code')].filter(isValue) }))
    const [a, b] = sides.map(({ lines }) => lines)
    const words = (a, b) => align(a.map(({ text }) => text), b.map(({ text }) => text), (i, j) => (a[i].differs = b[j].differs = false))
    const textOf = (line) => line.map(({ text }) => text).join('')
    // lines between two that are the same are compared in order: the first with the first
    let [i, j] = [0, 0]
    const upTo = (to, toB) => {
      for (; i < to && j < toB; i++, j++) words(a[i], b[j])
      ;[i, j] = [to, toB]
    }
    align(a.map(textOf), b.map(textOf), (to, toB) => (upTo(to, toB), words(a[i++], b[j++])))
    upTo(a.length, b.length)

    sides.forEach(({ lines, values }, side) => {
      const others = new Set(sides[1 - side].values.map((el) => el.textContent))
      for (const el of values) if (!others.has(el.textContent)) el.replaceChildren(make('ins', {}, ...el.childNodes))
      const all = new Map()
      for (const line of lines)
        line.forEach((it, i) => {
          // what's between two words that differ goes with them, or it's all in small bits
          if (!it.differs && !/\w/.test(it.text) && line[i - 1]?.differs && line[i + 1]?.differs) it.differs = true
          all.set(it.node, [...(all.get(it.node) ?? []), it])
        })
      for (const [node, its] of all) {
        // the line breaks aren't in the lines
        const runs = []
        const add = (text, differs) => (runs.at(-1)?.differs === differs ? (runs.at(-1).text += text) : runs.push({ text, differs }))
        for (const [text] of node.data.matchAll(/\n|\w+|[^\S\n]+|[^\w\s]/g)) text === '\n' ? add(text, false) : add(text, its.shift().differs)
        node.replaceWith(...runs.map(({ text, differs }) => (differs ? make('ins', { textContent: text }) : text)))
      }
    })
  }

  const review = async (body) => {
    const res = await fetch('review', { method: 'POST', body: JSON.stringify(body) })
    if (!res.ok) throw new Error(await res.text())
    await update()
  }

  const article = ({ id, title, kind, before, after, hash, review: said }) => {
    const sides = [['before', before], ['after', after]].filter(([, html]) => html !== null).map(([name, html]) => make('div', { className: name }, make('h5', { textContent: name }), make('div', { innerHTML: html })))
    if (sides.length === 2) mark(...sides.map((side) => side.lastChild))
    const error = make('p', { className: 'mistake' })
    const send = (body) => review({ id, hash, ...body }).catch((e) => (error.textContent = `not saved: ${e.message}`))
    const text = make('textarea', { ariaLabel: 'reason', placeholder: "what's wrong with it? ⌘ enter to send, escape to close" })
    const form = make('form', { hidden: true }, text, make('button', { textContent: 'send' }))
    form.onsubmit = (e) => (e.preventDefault(), text.value.trim() && send({ is: 'rejected', text: text.value.trim() }))
    text.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit()
      if (e.key === 'Escape') form.hidden = true
    }
    const name = kind === 'removed' ? make('span', { className: kind, textContent: id }) : make('a', { className: kind, href: pageOf(id), textContent: id })
    return make(
      'article',
      { title: title === id ? '' : title },
      make('h4', {}, name, make('span', { className: 'count', textContent: said === 'rejected' ? `${kind}, rejected` : kind })),
      make('div', { className: 'versions' }, ...sides),
      make(
        'div',
        { className: 'actions' },
        make('button', { textContent: 'approve', onclick: () => send({ is: 'approved' }) }),
        ...(said === 'rejected' ? [] : [make('button', { className: 'resolve', textContent: 'reject', onclick: () => ((form.hidden = !form.hidden), form.hidden || text.focus()) })]),
      ),
      form,
      error,
    )
  }

  // each is kept while it's the same, with what's being written in it
  let shown = new Map()
  const show = ({ changes, code }) => {
    const waiting = changes.filter(({ review }) => review === null)
    count.textContent = waiting.length ? ` ${waiting.length}` : ''
    count.title = waiting.length ? `${waiting.length} waiting for you` : ''
    if (!list) return
    const open = [...waiting, ...changes.filter(({ review }) => review === 'rejected')]
    const next = new Map(open.map((it) => [`${it.id} ${it.hash} ${hash(it.before)} ${it.review}`, it]).map(([key, it]) => [key, shown.get(key) ?? article(it)]))
    for (const [key, el] of shown) if (!next.has(key)) el.remove()
    ;[...next.values()].forEach((el, i) => list.children[i] !== el && list.insertBefore(el, list.children[i] ?? null))
    shown = next
    const approved = changes.length - open.length
    summary.textContent = `${waiting.length} waiting, ${open.length - waiting.length} rejected, ${approved} approved since the last commit`
    files.textContent = code.length ? `Code that changed too: ${code.join(', ')}` : ''
  }
  const hash = (html) => (html === null ? 0 : [...html].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) | 0, 7))
  const summary = make('p', { className: 'never' })
  const files = make('p', { className: 'never' })

  const update = async () => {
    const res = await fetch('waiting')
    if (!res.ok) throw new Error(await res.text())
    show(await res.json())
  }
  const tell = (e) => list && (summary.textContent = `can't compare with the last commit: ${e.message}`)

  if (location.protocol.startsWith('http')) {
    document.querySelector('nav > a:last-of-type').after(link)
    list?.before(summary, files)
    update().catch(tell)
    // from comments.js, which is told by the server
    addEventListener('changes', () => update().catch(tell))
  }
}
