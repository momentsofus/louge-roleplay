# Contributing to Louge Roleplay

Louge is a production web app, so changes should be small, reviewed, and verified before they reach `master`.

## Branches

- `master` is the protected production branch.
- Use `feature/<short-name>` for features.
- Use `fix/<short-name>` for bug fixes.
- Use `hotfix/<short-name>` for urgent production fixes.

## Pull requests

Before opening or merging a PR:

1. Keep the diff focused and easy to review.
2. Fill in the PR template, especially verification and deployment notes.
3. Run the smallest meaningful checks locally.
4. Wait for GitHub Actions to finish.
5. Resolve review conversations before merging.

Recommended checks for most changes:

```bash
npm run build
npm run i18n:check
npm run smoke:test
```

For release or static asset changes, also confirm:

- `CHANGELOG.md` is updated for user-visible changes.
- `package.json` / `package-lock.json` version is updated when cutting a release.
- Static CSS/JS query versions are updated when generated assets change.
- `.env.example` reflects new or changed environment variables.

## Deployment awareness

Document whether a change requires:

- database migration or backfill;
- service restart;
- cache busting;
- new secrets or environment variables;
- rollback steps.

Do not commit real secrets, production logs with private user data, or generated local databases.
