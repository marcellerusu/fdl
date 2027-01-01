---
name: reference
description: Show the reference made from `spec/` on http://localhost:4004, and watch the user's comments on its cases, acting on each one and replying as it comes in. Use when asked to start, open or serve the reference, or to watch, look at or answer its comments (`spec/comments.json`).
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

## Keep watching

A Monitor ends after 30 minutes. When it expires, start it again the same way: nothing is missed, since it prints what's still unanswered. If the server's task ends, start it again too.

When the user says to stop, stop the Monitor, and the server if you started it, with TaskStop.
