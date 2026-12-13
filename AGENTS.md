# Working on Trestle

- Keep the repository and previews private. Confirm `git remote get-url origin` is christopherrbrown3/trestle-railway before pushing. Use only existing allowances. No credentials, unrelated changes or edits to global settings.
- Check the private project and existing PRs before creating a workspace. Use an isolated Orca worktree for parallel work. Work only inside your assignment, reserve ports and Blender access with the producer, and keep scratch files under ignored output/. Use the shared dependency installation for short-lived worktrees when the lock matches.
- Read PRODUCT.md, docs/architecture.md and docs/references.md. Maintain the scale and data contracts. Store reproducible sources and document licenses. Avoid network calls at runtime.
- Keep commits focused and send the producer a handoff with branch, exact SHA, tests, evidence and gaps. Open linked PRs. Use native auto-merge on reviewed heads with strict required checks. Synchronize with main by merging. Preserve history, retain meaningful tests and investigate failures.
- Run npm run verify and appropriate browser tests. A new feature needs behavior tests. Visible changes need an inspected capture in a real browser. Name the browser and hardware, and separate emulation from physical tests.
- After a green merge, check ignored and untracked files, stop only your tasks, preserve useful artifacts and return the worktree for removal. Leave main usable and the project board current.
