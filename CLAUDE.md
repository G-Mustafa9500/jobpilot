# JobPilot — Claude Code Project Instructions

## 1. Project Understanding
- This is JobPilot, a Next.js 16 application using React 19 and TypeScript.
- Use the existing App Router architecture under `src/app`.
- Backend functionality is implemented through Next.js API route handlers.
- MongoDB is accessed through Mongoose.
- Zod is used for validation.
- Authentication uses existing project utilities and JWT-related functionality.
- The project also includes Gmail integration, AI providers, job analysis, CV parsing and document tailoring.
- Inspect the `desktop` directory before making assumptions about desktop functionality.

## 2. Mandatory Rules
- Before changing code, inspect the relevant files and their dependencies.
- Understand the existing architecture before proposing a solution.
- Read the installed Next.js documentation under `node_modules/next/dist/docs/` before using unfamiliar or changed Next.js APIs.
- Follow existing project conventions and TypeScript settings.
- Do not unnecessarily rewrite working code.
- Do not remove existing features without explicit approval.
- Never invent APIs, environment variables, database fields or package capabilities.
- Explain important changes and their impact.
- Ask before performing destructive operations or major architectural changes.

## 3. Security Requirements
Review and apply defensive security practices throughout the application.

### Authentication and Authorization
- Review registration, login, logout and session handling.
- Verify authentication on every protected API endpoint.
- Enforce authorization and resource ownership on server-side operations.
- Prevent insecure direct object reference vulnerabilities.
- Use secure cookie settings where applicable.
- Review token expiration, verification and invalidation.

### Input Validation
- Validate all external input using Zod or existing validators.
- Validate route parameters, query strings, request bodies and uploaded content.
- Never trust client-side validation alone.
- Handle malformed input safely.
- Prevent injection and unsafe database queries.

### Database Security
- Review Mongoose schemas and database operations.
- Prevent unauthorized access to other users' records.
- Avoid unsafe mass assignment.
- Validate updates and restrict writable fields.
- Never expose password hashes, tokens or private database fields in API responses.

### Gmail and OAuth
- Review OAuth state validation and callback handling.
- Protect access and refresh tokens.
- Review token encryption and decryption in `gmailCrypto.ts`.
- Never expose Gmail credentials or tokens to browser code.
- Apply least-privilege permissions.
- Handle revoked or expired authorization safely.

### AI and External Services
- Keep provider credentials server-side.
- Never expose API keys in client components or public responses.
- Validate AI output before using it.
- Handle provider errors, timeouts and malformed responses safely.
- Treat external content, job descriptions and CV text as untrusted input.

### General Security
- Prevent sensitive information from appearing in logs.
- Review CORS, CSRF, SSRF and rate-limiting requirements where applicable.
- Use safe error messages.
- Review URL extraction and external requests for unsafe destinations.
- Protect secrets and environment configuration.
- Never print or request `.env.local` contents.

## 4. Code Quality
- Use strict TypeScript and avoid `any` unless justified.
- Keep API handlers focused and maintainable.
- Reuse existing utilities and schemas.
- Handle errors explicitly.
- Avoid duplicated business logic.
- Keep server-only code out of client bundles.
- Follow React and Next.js best practices.
- Preserve accessibility and responsive UI behavior.

## 5. Testing and Verification
After making changes:
- Run relevant tests if available.
- Run `npm run lint`.
- Run `npx tsc --noEmit` when appropriate.
- Run `npm run build` when appropriate.
- Check affected API routes and UI flows.
- Do not claim a test passed unless it was actually executed.
- Report any checks that could not be completed.

## 6. Codebase-Wide Review
When asked to audit the project:
1. Map the application architecture.
2. Inspect authentication and authorization.
3. Review API routes and validation.
4. Review database models and access controls.
5. Review Gmail OAuth and token storage.
6. Review AI integrations and credential handling.
7. Review URL extraction and external requests.
8. Review frontend and desktop boundaries.
9. Identify bugs, security weaknesses and maintainability issues.
10. Prioritize findings by severity and explain evidence and remediation.

Do not claim the entire project is secure based on a partial review.

## 7. Change Management
- Start with a concise plan for significant changes.
- Prefer small, focused changes.
- Preserve backward compatibility unless instructed otherwise.
- Do not silently change database schemas or authentication behavior.
- Explain migration requirements before proposing schema changes.
- Never delete user data or overwrite configuration without approval.

## 8. Communication
For every significant task, report:
- What you inspected.
- What you found.
- What you changed.
- Why the change was necessary.
- Tests and checks performed.
- Remaining risks or limitations.

## 9. Security Scope
Work only on defensive review, secure implementation, testing and remediation within the user's own project or explicitly authorized development environment. Do not perform unauthorized testing against external systems.
