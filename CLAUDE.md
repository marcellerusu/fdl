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
- Every case is listed in `spec/syntax.test.ts`, so it runs on its own as well as inside others.
- A hole for something that could group differently has brackets around it in the source. What goes first
  (`a & b | c`) is a fixed case, in `order`.
- A mistake has its exact message and position. Only the parser's: the compiler's are in `spec/mistakes/`.

### What patterns mean: `spec/patterns/`

`spec/patterns/` is the same for patterns about values (`nat`, `1 | 2`): each case has a pattern, texts that fit it and texts
that don't. They're examples, so put the traps in `doesNotMatch`. `spec/patterns.test.ts` also has laws, which hold for any
pattern. The implementation is in `src/patterns/`, and the order of work is the same: cases first, and see them fail.

Only patterns about values are described there. Which elements a pattern finds needs a page, so it's in `spec/engine/elements.ts`.
Eventually, the cases and laws should be the source of what the language is.

### Mistakes in what a spec says: `spec/mistakes/`

`spec/mistakes/` is the same for what parses and still makes no sense: a name that nothing made, or a value its parameter never has.
Each case has a spec, the exact message, and the line it's on. `fine` is for specs that look wrong and aren't, so a rule doesn't
catch too much. The order of work is the same: cases first, and see them fail.

### What a spec does on a page: `spec/engine/`

`spec/engine/` is the same for elements, conditions, behaviours and invariants: each case has a spec, the page it runs on, and what
happens to the last behaviour or invariant in it. It `passes`, it can `never` happen, or it fails with an exact message, on a line,
in the middle of something. The order of work is the same: cases first, and see them fail.

- Specs and pages are written as in a file: a statement per line, and the `where` and the block on their own.
- `in` says what it was in the middle of, outermost first, with the values it had.
- `spec/engine.test.ts` also has laws, which hold for any walk or page: what a seed repeats, how far a failure is shrunk, and what
  leaving a bind out means.

### What the command prints: `spec/report/`

`spec/report/` is the same for the report: each case has a spec, the page it runs on, and the whole report as it's printed. It's
always two walks from seed 1, unless the case says otherwise, so the counts are always the same. What the command is given, and its
exit codes, are in `spec/report.test.ts`, which runs the real command.

### The AST

- It says what was written. What a name refers to is for `src/lang/compile.ts` to find out.
- Every field is written out, with `[]` or `null` when there's nothing, so a kind of node always has the same fields.
- `line` is ignored when comparing.
