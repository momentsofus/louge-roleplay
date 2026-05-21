# Security Policy

## Reporting a vulnerability

Please do not open a public issue for vulnerabilities. Report security problems privately through GitHub Security Advisories for this repository.

Include, when safe:

- affected route or feature;
- reproduction steps;
- expected impact;
- relevant logs with secrets and private user data removed.

## Supported branch

Security fixes target the protected `master` branch unless a release branch is explicitly created.

## Handling secrets and private data

- Never commit `.env`, tokens, cookies, session data, production databases, or private chat contents.
- Use `.env.example` for documented configuration only.
- Prefer least-privilege credentials for integrations and deployments.
