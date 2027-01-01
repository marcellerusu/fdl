# fdl (frontend description language)

A language for describing web apps, whose only subject is the rendered DOM.
A spec declares patterns over the page, behaviours as guarded actions, and
invariants. The runner checks them by randomly exploring the live app.

```
pattern count(n: nat) is <any role="status">{n}</any>
pattern plus() is <button>+</button>

behaviour increment(n: nat)
  where some(count(n))
{
  click plus()
  assert some(count(n: n + 1))
}
```

- **Patterns match and bind.** `count(n)` locates the element and reads `n`
  from its text. The same pattern is used to query, to extract and to act.
- **Behaviours are guarded actions.** A precondition (`where`), an action and a
  postcondition. A behaviour never builds the state it needs. Random walks over
  the enabled behaviours reach it.
- **Invariants** are checked on load and after every action.

A failure is shrunk to the shortest walk that reproduces it, and its seed replays
that walk deterministically. Against an app whose counter skips from 3 to 5:

```
failed
  assert failed
    at counter.fdl:8: assert some(count(n: n + 1))
    in increment(n: 3)
    after 4 steps. The last one fails:
      increment(n: 0)
      increment(n: 1)
      increment(n: 2)
      increment(n: 3)
    rerun: npx tsx src/cli.ts counter.fdl counter.html --seed 1932916047 --walks 1 --steps 6
```

## Purpose

The spec is the source of truth. The loop:

1. An LLM reads the spec and generates an HTML app.
2. The spec runs against that generated app.
3. The result says whether the app does what the spec says.
4. The LLM uses the report of what failed to fix the app, and the loop repeats
   until every behaviour passes.

## Principles

- **State lives in the DOM.** Every web app being specified must expose its state
  in the DOM (e.g. `data-state`, `data-is-mine`), and the spec never refers to the
  implementation. This is a deliberate limitation: it is what makes behaviours
  checkable from the outside, so one spec checks any implementation. The DOM defines
  the domain too. For example, the board is whatever cells exist, so specs contain no
  bounds checks.
- **The app updates before its event handler returns.** The runner never waits: right
  after an action, it checks the page as it is. An update that comes later, from a
  timer, a promise or a request, is too late, and the assertion fails.
- **Unspecified behaviour is the spec author's responsibility.** Whatever the spec
  doesn't constrain, the generated app is free to choose. Example: `open` in
  `examples/minesweeper.fdl` only clicks cells without a mine, so what clicking a mine does
  is up to the app.
- **No ambiguity.** When there's a choice between short and explicit, the syntax
  is explicit. Every argument is written out, and every new name is made in a
  place you can see.
- **Behaviours are data.** A behaviour's body doesn't run anything. It's compiled
  to a list of commands, and an interpreter runs them later. That lets the
  interpreter look at a body before running it, which is how a call at the start
  of a behaviour adds to its `where`.
- **No comments.** Nothing in a spec is only for the reader. Behaviour explained
  in a comment is never checked, so whatever matters has to be specified. `//` and
  `/*` are errors (in the text of a literal, they're just text).

## Running

```
npm install
npx playwright install chromium
npx tsx src/cli.ts app.fdl app.html [--walks N] [--steps N] [--seed N]
```

To step through a walk in a browser window, and explore what else the app does from any
step, add `--debug`, with the seed from a `rerun:` line:

```
npx tsx src/cli.ts counter.fdl counter.html --seed 1932916047 --steps 6 --debug
```

The language is specified in `spec/`, as cases that run: `npm run reference` shows them on
http://localhost:4004. The debugger is described in `DEBUGGER.md`. Examples are in `examples/`.
