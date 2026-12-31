# Before any change here: check wombi-app first

This repository is the wombi.store website. It is one part of Wombi; the rules and the one list of
what is live, in flight and done live in the `yauridegroot11-dev/wombi-app`
repository. The founder asked for this on 2026-12-30.

Before any change or publish:

1. Read wombi-app's AGENTS.md ("Before any change or publish") and
   docs/STATUS.md. Without a clone:

   ```bash
   gh api repos/yauridegroot11-dev/wombi-app/contents/AGENTS.md --jq .content | base64 -d
   gh api repos/yauridegroot11-dev/wombi-app/contents/docs/STATUS.md --jq .content | base64 -d
   ```

2. Look at this repository too: `git fetch && git log --oneline -15 origin/main && git branch -r --sort=-committerdate | head -15 && gh pr list`.
3. Tell the founder in three lines what is already done, what is in flight
   that this could clash with, and what you will do. If it is done or clashes,
   stop and ask.
4. After the change, add its line to docs/STATUS.md in wombi-app (date, what,
   this repository, merged / live / waiting, the pull request or commit).
