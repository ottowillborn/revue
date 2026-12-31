# ReVue

## Releases and deploys

- Pushing to `main` does **not** deploy. It only runs CI (typecheck, tests, build).
- The **Release** workflow (`.github/workflows/release.yml`) is the only way to
  production. Run it on `main` with a `patch`, `minor` or `major` bump:

  ```bash
  gh api -X POST repos/ottowillborn/revue/actions/workflows/release.yml/dispatches -f ref=main -f 'inputs[bump]=patch'
  ```

- It re-runs the checks, commits `Release X.Y.Z`, tags `vX.Y.Z`, publishes a
  GitHub release, then deploys that tag to Vercel production.
- Never bump the version in `package.json` or create a tag by hand; the workflow does both.
- A release ships everything on `main`, so check what is unreleased first:
  `git fetch --tags origin main && git log $(git describe --tags --abbrev=0 origin/main)..origin/main`.
- The workflow pushes its release commit to `main`. Fetch again before the next push.
- The release is done only when both jobs pass. The deploy job can fail after the
  version is tagged and released; re-run that job rather than releasing again.
- Every push to another branch gets its own Vercel preview.

One-time setup (Vercel token and project IDs) is in the README under "Deploy".
