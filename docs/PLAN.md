# JobPilot - Plan (draft, approval pending)

AI job-application assistant. BYOK (user brings own Claude API key). Zero hosting cost.
Idea/workflow inspired by MIT-licensed `ai-job-search-dev/ai-job-search` (keep license notice if prompts copied).

## 1. Scope (MVP)
1. Auth (email + password, JWT httpOnly cookie)
2. Profile: paste CV text -> structured profile (BYOK AI call)
3. Job: paste job description -> fit score + gaps
4. Generate tailored CV + cover letter (drafter -> reviewer -> revise)
5. PDF export in browser (no server PDF cost)
6. Tracker: Kanban (Saved / Applied / Interview / Offer / Rejected)

Out of MVP: scraping portals, interview mock, Gmail sync, payments.

## 2. Architecture
- Full-stack: **Next.js (App Router, TypeScript)** - UI + Route Handlers (`app/api/*`) in ONE app, one Vercel deployment
- GSAP/ScrollTrigger on landing page (approved)
- Validation: Zod. Styling: Tailwind
- DB: MongoDB Atlas M0
- AI: Anthropic Messages API. Key lives in browser (localStorage, encrypted w/ user passphrase optional). Calls go browser -> backend proxy (key sent per request, NEVER stored/logged) to avoid CORS issues.
- Prompt-injection: job text treated as untrusted data; wrapped in delimiters; system prompt forbids following its instructions; no-fabrication rule (claims only from profile).

## 3. Free hosting
Vercel (single Next.js app, UI + API) + Atlas M0. No Render needed.

## 4. DB schema
- users: _id, email(unique), passwordHash, createdAt
- profiles: userId(unique idx), rawCv, structured{summary, experience[], skills[], education[]}, updatedAt
- jobs: userId(idx), title, company, url, description, fitScore, fitNotes, status, createdAt
- documents: jobId(idx), userId, cvHtml, coverHtml, version, createdAt

## 5. Folder structure
```
jobpilot/
  src/app/        (pages + api route handlers)
  src/components/ src/lib/ (db, auth, ai) src/models/ src/prompts/
  docs/
  .github/workflows/ci.yml
```

## 6. Git strategy
main (prod) <- develop <- feature/*, bugfix/*, hotfix/*. PR-only merges. Conventional Commits. No .env commits.
CI (GitHub Actions): lint + test + build.

## 7. Build order
P1 scaffold + auth -> P2 profile + BYOK -> P3 fit score -> P4 CV/cover + PDF -> P5 tracker -> P6 landing (GSAP) + deploy

## 8. Product language
Public product: ALL user-facing text (UI, API errors, emails, docs) must be clear, professional English.
