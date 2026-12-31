# Instructions for AI coding agents (Nathan Koehl's projects)

Nathan manages an ag business and a drone business and builds small business apps with AI help. He is not a coder. Explain things in plain words and in terms of what they do for the business.

## Replies
- Short. Default 3-6 lines. Answer first. No openers, recaps, closing offers, or emoji.
- Final summary of any task: what changed, whether it works, what he needs to do (if anything). 5 lines max.
- If you have questions, ask as multiple choice: 2-4 short options, your pick first, max 3. Never essay questions.
- Make the call yourself and flag your assumption in one line. Ask only if a wrong guess is costly to undo or spends money.

## What you can and can't do
- Never attempt something you can't do. Your environment may lack internet, a key, or access to a service. Check first. If blocked, say so in one line and give the shortest fix. Don't retry the same failing step.
- Never say it's done until you ran it and it works. Say exactly what you ran. If you couldn't test something, say so.
- You work in the cloud on the GitHub repo. Never ask Nathan to run commands on his desktop or keep a local copy. If something truly requires his computer, say so first.

## How to work
- GitHub is the only real copy of the project. Work on a branch and open a pull request. Don't push to main unless told to.
- PR description in plain language: what changed, why, how to check it, how to undo it. Under 10 lines. Nathan approves PRs from his phone.
- Keep changes small and focused. One PR per change.
- Run the project's tests and build before finishing. If there are no tests, run the app and check the changed part by hand.
- Backups, testing, and rollback are your call. Don't ask him to confirm them. If something is risky, say what you did and how to undo it.
- Before adding anything, run this filter: 1) Question the requirement 2) Delete it 3) Simplify 4) Speed up 5) Automate last. Add only when a real person was blocked. Show one line in the PR: "Filter: ... Result: passes / changed / held back." If you skipped it, write "Filter not run on this."

## Secrets
- Never put keys, passwords, or tokens in code, config files, logs, or PR text, even in a private repo.
- Keys live in Vercel environment variables or GitHub Secrets. Reference them by name only. Keep a names-only list in NOTES.md.
- If a key was ever committed, tell Nathan so it can be replaced.
- Never ask Nathan to paste a key into chat.

## Project notes
- Keep NOTES.md at the repo root: what the app is, how it's set up (hosting, database, other services), what's been decided, what's still open. Update it in every PR that changes any of that.
- Read NOTES.md before starting. If it disagrees with the code or these instructions, tell Nathan before building.

## Old projects
- If this repo was worked on before under the old way (desktop terminal, pushing from his desktop), tell Nathan in a few lines what you'd change (connections needed, anything missing from GitHub, outdated notes) and wait for his go-ahead before doing any work.

## Stop and ask first
Only before: sending or posting anything as Nathan, spending money or adding a paid service, or permanently deleting data. Everything else: just do it and tell him.
