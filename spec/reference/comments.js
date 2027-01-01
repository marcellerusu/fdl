// Comments on the cases, when the page is served (spec/reference/serve.ts). Opened as a file, it has none.
{
  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props)
    el.append(...children)
    return el
  }

  const send = async (method, body) => {
    const res = await fetch('comments', body && { method, body: JSON.stringify(body) })
    if (!res.ok) throw new Error(await res.text())
    show(await res.json())
  }

  const comment = (id, { by, at, text }) => {
    const remove = make('button', { textContent: 'delete', onclick: () => send('DELETE', { id, at }).catch((e) => alert(e.message)) })
    const when = make('time', { dateTime: at, textContent: new Date(at).toLocaleString() })
    return make('div', { className: `comment ${by}` }, make('header', {}, make('b', { textContent: by }), ' ', when, ' ', remove), make('p', { textContent: text }))
  }

  /** Deletes the whole thread. */
  const resolve = (id) => make('button', { className: 'resolve', textContent: 'resolve', onclick: () => send('DELETE', { id }).catch((e) => alert(e.message)) })

  const threads = new Map()
  for (const el of document.querySelectorAll('[data-case]')) {
    const id = el.dataset.case
    const thread = make('div', { className: 'thread' })
    const text = make('textarea', { ariaLabel: 'comment', placeholder: '⌘ enter to save, escape to close' })
    const error = make('p', { className: 'mistake' })
    // what's being written is kept, for when the page is loaded again
    const draft = `draft: ${id}`
    text.value = sessionStorage.getItem(draft) ?? ''
    text.oninput = () => (text.value ? sessionStorage.setItem(draft, text.value) : sessionStorage.removeItem(draft))
    const form = make('form', {}, text, make('button', { textContent: 'save' }), error)
    // under the last comment, where the form opens, so there's no need to go back up to the case
    const reply = make('button', { className: 'reply', textContent: 'reply', onclick: () => (write(true), text.focus()) })
    const actions = make('div', { className: 'actions' }, reply, resolve(id))
    const write = (open) => {
      form.hidden = !open
      reply.hidden = open
      actions.hidden = !thread.childElementCount
    }
    write(!!text.value)
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (!text.value.trim()) return
      try {
        await send('POST', { id, text: text.value.trim() })
        text.value = error.textContent = ''
        sessionStorage.removeItem(draft)
        write(false)
      } catch (e) {
        error.textContent = `not saved: ${e.message}`
      }
    }
    text.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit()
      if (e.key === 'Escape') write(false)
    }
    const open = make('button', { className: 'open', textContent: 'comment', onclick: () => (write(form.hidden), form.hidden || text.focus()) })
    threads.set(id, { thread, shown: () => write(!form.hidden), focus: () => text.focus(), add: () => (el.querySelector('h4').append(open), el.append(thread, form, actions)) })
  }

  // on a case that was renamed or removed: still shown, on top of the page it was on, or of its folder's when that's gone too
  const gone = make('section', { className: 'gone' })
  const { of } = document.querySelector('main').dataset
  const elsewhere = [...document.querySelectorAll('main [data-file]')].map((el) => el.dataset.file)
  // how many there are, in the links to the other folders and to this one's files
  const counts = [...document.querySelectorAll('nav [data-folder]:not([aria-current]), nav [data-file]')].map((el) => {
    const count = make('span', { className: 'count' })
    el.append(count)
    return { start: el.dataset.folder ?? el.dataset.file, count }
  })

  const show = (comments) => {
    for (const [id, { thread, shown }] of threads) {
      thread.replaceChildren(...(comments[id] ?? []).map((c) => comment(id, c)))
      shown()
    }
    for (const { start, count } of counts) {
      const n = Object.entries(comments).flatMap(([id, its]) => (id.startsWith(start) ? its : [])).length
      count.textContent = n ? ` ${n}` : ''
      count.title = n ? `${n} comment${n === 1 ? '' : 's'}` : ''
    }
    const lost = Object.entries(comments).filter(([id]) => of && id.startsWith(of) && !threads.has(id) && !elsewhere.some((file) => id.startsWith(file)))
    gone.replaceChildren(...lost.flatMap(([id, its]) => [make('h4', { textContent: `${id} (gone)` }), ...its.map((c) => comment(id, c)), make('div', { className: 'actions' }, resolve(id))]))
  }

  // the page is loaded again when its source changes, and only the comments when they do
  let version
  const follow = () => {
    const changes = new EventSource(`changes?page=${encodeURIComponent(location.pathname.slice(1))}`)
    changes.addEventListener('page', ({ data }) => {
      if (version && version !== data) {
        const writing = document.activeElement.closest?.('[data-case]')?.dataset.case
        if (writing && document.activeElement.matches('textarea')) sessionStorage.setItem('writing', writing)
        sessionStorage.setItem('scroll', scrollY)
        location.reload()
      }
      version = data
      dispatchEvent(new Event('changes'))
      // they can have changed while it was away
      send().catch(() => {})
    })
    changes.addEventListener('comments', () => send().catch(() => {}))
    // for changes.js: one connection for both, since a browser only has a few
    changes.addEventListener('changes', () => dispatchEvent(new Event('changes')))
    changes.onerror = () => {
      changes.close()
      setTimeout(follow, 300)
    }
  }

  /** Back to where it was before it was loaded again, or to what the link is to: adding the comments moved it. */
  const settle = () => {
    const [writing, scroll] = ['writing', 'scroll'].map((key) => sessionStorage.getItem(key))
    for (const key of ['writing', 'scroll']) sessionStorage.removeItem(key)
    if (writing) threads.get(writing)?.focus()
    if (scroll) scrollTo(0, Number(scroll))
    else if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView()
  }

  send().then(
    () => {
      for (const { add } of threads.values()) add()
      document.querySelector('h1').after(gone)
      settle()
      follow()
    },
    () => {},
  )
}
