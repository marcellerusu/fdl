---
name: reference
description: Show the reference made from `spec/` on http://localhost:4004, and watch the user's comments on its cases, acting on each one and replying as it comes in. It also shows which cases changed since the last commit, for the user to approve or reject. Use when asked to start, open or serve the reference, to watch, look at or answer its comments (`spec/comments.json`), or to see what's waiting for approval.
---

## Start

1. Check if it's already running: `curl -sf -o /dev/null http://localhost:4004/comments`. If it is, use that one.
2. If not, run `npm run reference` with Bash and `run_in_background`, and repeat the check until it passes. If it doesn't, read the task's output and say what's wrong.
3. Start a Monitor, with `timeout_ms: 1800000` and the description "comments on the reference":

   ```sh
   node .claude/skills/reference/watch.mjs
   ```

4. Give the user the link, and end the turn. Comments arrive as notifications.

If they only asked to look at the comments, skip all of this: `node .claude/skills/reference/watch.mjs --once` prints the unanswered ones and exits.

## When a comment comes in

The watcher prints each comment of the user's that has no reply from claude after it, as `<id of the case>: <text>`. That includes ones from before it started. These are the user's requests, as if typed here.

1. Read the whole thread in `spec/comments.json`, and the case: `syntax/behaviour/click` is `click` in `spec/syntax/behaviour.ts`.
2. Do what it asks, in the order CLAUDE.md gives: the case first, see it fail, then the implementation. If it's a question, only answer it. If it's unclear, ask in the reply, one question.
3. Run the tests for what changed. The page updates by itself.
4. Reply, in a sentence or two: what changed, or the answer.

   ```sh
   node .claude/skills/reference/reply.mjs syntax/behaviour/click <<'EOF'
   Renamed to `press`.
   EOF
   ```

   Always reply with this, not by editing the file: the user can be commenting at the same time.

Take several comments one at a time, oldest first, and reply to each when it's done. Never delete a comment. If a case is renamed, rename its id in `spec/comments.json` too. Don't commit unless asked.

## Changes, which the user approves or rejects

http://localhost:4004/changes.html has each case that isn't as in the last commit, before and after, and the nav of every page has how many are waiting. It finds them by itself: there's nothing to add when you change a case. Code is only listed, since the cases say what it has to do.

- **Only the user approves.** Never write to `spec/reviews.json`, or send anything to `/review`.
- A rejection comes in as a comment that starts with `Rejected:`, with the reason. Fix the case, or put it back as it was, along with the code and the other cases that go with it. Then reply as to any comment. If the reason leaves it open, ask.
- An approval is of one version. If you change an approved case again, it's waiting again, so say so in the reply.
- Changes that no case shows can't be approved there. If you change what the language does and nothing new is waiting, a case is missing: add it.
- After a change, tell the user how many are waiting, with the link.

A commit accepts everything and empties the list. So when asked to commit, first run

```sh
node .claude/skills/reference/waiting.mjs
```

and if it lists anything, say what and ask, instead of committing. If the user says to commit anyway, do.

## Keep watching

A Monitor ends after 30 minutes. When it expires, start it again the same way: nothing is missed, since it prints what's still unanswered. If the server's task ends, start it again too.

When the user says to stop, stop the Monitor, and the server if you started it, with TaskStop.
