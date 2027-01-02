# Working on fdl

`spec/` is the spec of the language, written as cases and laws that run: change it first, then the implementation. `test/` has
ordinary tests, of what isn't the language: the debugger's window.

## Syntax changes start in `spec/syntax/`

`spec/syntax/` is the reference for the syntax and its AST: what goes in, what comes out, and the exact error for
each mistake. Any work on the syntax (new syntax, a change to a node, a parse error, a fix) goes in this order:

1. Write the syntax down in `spec/syntax/` first: its cases, and the mistakes with their messages.
2. Run `npx tsx --test spec/syntax.test.ts` and check that they fail, for the reason you expect.
3. Then change the implementation (`src/lang/`) until they pass.

Never change a case to match what the parser happens to do.

`npx tsx spec/syntax/show.ts <case> [how many]` prints samples of a case, to read its AST whole.

### Writing a case

```ts
export const plus = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} + ${r}`,
  out: { kind: 'binary', op: '+', l: l.out, r: r.out },
}))
```

- The first argument says what goes in the holes, and the second writes the source and its AST. No conditions or helper
  logic there: a case that needs an `if` is two cases.
- Each piece of syntax is written once, and the others have it in a hole: `attrPattern` takes an `argument`, instead of a case for each kind of
  value pattern. Before adding a case, check if a hole can have it. What's defined further down, or has itself inside, goes in with `later`.
- `equal.where({ l: whole })` is the same case with something else in a hole. That's how other folders use these, instead of writing their own.
- What's written the same way for several things is a case with `unknown` in its holes: `|` and `&` in `joins.ts`, each `for` in `loops.ts`. It
  can't be tried until `where` says what they are, `or.where({ a: single, b: single })`. A `oneOf` has `where` too, for all of its cases at once.
- Every case is listed in `spec/syntax.test.ts`, so it runs on its own as well as inside others.
- A hole for something that could group differently has brackets around it in the source. What goes first
  is a case of its own: `andThenOr` in `joins.ts`, or a fixed one, in `order` in `values.ts`.
- A mistake has its exact message and position. Only the parser's: the compiler's are in `spec/mistakes/`.

### What patterns mean: `spec/patterns/`

`spec/patterns/` is the same for patterns about values (`nat`, `1 | 2`): each case has a pattern, texts that fit it and texts
that don't. They're examples, so put the traps in `doesNotMatch`. `spec/patterns/laws.ts` has laws, which hold for any
pattern. The implementation is in `src/patterns/`, and the order of work is the same: cases first, and see them fail.

Only patterns about values are described there. Which elements a pattern finds needs a page, so it's in `spec/engine/elements.ts`.
Eventually, the cases and laws should be the source of what the language is.

### Laws: `laws.ts`

What's true of everything, where a case is one example. `law` has what it says, as a sentence, what it holds for any of, and the
check. The tests run each one that's exported, and the reference shows them.

### Mistakes in what a spec says: `spec/mistakes/`

`spec/mistakes/` is the same for what parses and still makes no sense: a name that nothing made, or a value its parameter never has.
Each case has a spec, the exact message, and the line it's on. `fine` is for specs that look wrong and aren't, so a rule doesn't
catch too much. The order of work is the same: cases first, and see them fail.

### What a spec does on a page: `spec/engine/`

`spec/engine/` is the same for elements, conditions, behaviours and invariants: each case has a spec, the page it runs on, and what
happens to the last behaviour or invariant in it. It `passes`, it can `never` happen, or it fails with an exact message, on a line,
in the middle of something. The order of work is the same: cases first, and see them fail.

- Specs and pages are written as in a file: a statement per line, and the `where` and the block on their own.
- What's true of any pattern is a case about any pattern, not about `<i />`: take the syntax case and change its holes, `some.where({ pattern: element })`.
  `spec/engine/patterns.ts` has patterns that make sense, made in the same way, and `html`, which writes HTML that fits one from its AST. Fixed
  examples are for near misses, like `007` for a `nat`.
- `in` says what it was in the middle of, outermost first, with the values it had.
- `spec/engine/laws.ts` has laws, which hold for any walk or page: what a seed repeats, how far a failure is shrunk, and what
  leaving a bind out means.

### What the command prints: `spec/report/`

`spec/report/` is the same for the report: each case has a spec, the page it runs on, and the whole report as it's printed. It's
always two walks from seed 1, unless the case says otherwise, so the counts are always the same. What the command is given, and its
exit codes, are in `spec/report.test.ts`, which runs the real command.

### The reference: `spec/reference.ts`

`npx tsx spec/reference.ts` makes the reference from the cases: a page for each file in `spec/`'s folders, and one for each folder that
lists them, in `reference/` (not checked in).
Each folder's `reference.ts` makes its page. The same cases always give the same pages, and
nothing is written by hand: what's wrong on a page is fixed in its case.

- In `spec/syntax/`, choices are written with `oneOf`, not `fc.oneof`, so the page can list and link to what's in them.
- Syntax is shown as templates, with holes. What's made up in a hole can have `examples`, which are easier to read than what the tests try.
- The other folders' cases work with their holes, so each is shown as one example (`spec/reference/examples.ts`), with what else could be in it.
  One that takes any syntax (`some.where({ pattern: element })`) keeps its hole instead, with an example of each kind of syntax under it. Its other holes aren't shown.
- Sections come from the `// ---- title ----` comments in the source, so every file needs them.
- A case's `uses` has the ids of others, and the links go both ways. `syntaxOf` finds which syntax a spec uses, by parsing it.
- `npm run reference` shows it on http://localhost:4004, where the user comments on cases. It updates by itself when the source or the comments change. Comments are in `spec/comments.json`, by
  the id of the case: `syntax/behaviour/click` is `click` in `spec/syntax/behaviour.ts`.
- `changes.html` there has the cases that aren't as in the last commit, to approve or reject. Only the user does: what they said is in `spec/reviews.json` (not checked in),
  and a rejection is also a comment. Don't commit while something isn't approved, unless the user says to.
- When asked to look at the comments, read that file. Reply by adding `{ "by": "claude", "at": <now, ISO>, "text": ... }` after
  the others on that case. Only the user deletes comments. If you rename a case, rename its id there too.

### The AST

- It says what was written. What a name refers to is for `src/lang/compile.ts` to find out.
- Every field is written out, with `[]` or `null` when there's nothing, so a kind of node always has the same fields.
- `line` is ignored when comparing.
