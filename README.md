# SocraticMind AI

A general-purpose Socratic tutoring web app for any course or topic. Students enter a question, optionally name a course and learner level, and receive AI-generated guidance through a server-side OpenAI connection.

This repository contains the actual frontend and backend implementation. **There are no scripted lessons, prewritten tutoring replies, subject detectors, answer-key matches, or runtime mock-provider modes.** Every tutoring reply, including the first reply, requires a successful provider request. Automated tests use injected providers only inside `test/`.

## Quick start

Requirements: **Node.js 24+** and npm. There are no third-party runtime dependencies and no build step.

```bash
npm ci
npm start
```

Open **http://localhost:3000**. The interface loads without credentials and clearly reports **Setup required**. It does not simulate AI replies.

To enable tutoring, copy the blank environment template:

```bash
# macOS / Linux
cp .env.example .env
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

Privately edit `.env` and fill these two values:

```dotenv
OPENAI_API_KEY=your_own_key
OPENAI_MODEL=a_responses_api_model_available_to_your_account
```

These are illustrative values, not working credentials or model IDs. Use an actual Responses-compatible model ID from your own account. For image attachments, choose a model that accepts image inputs. Restart `npm start` after configuration changes.

An API account with usable model access and any required billing is needed. **No API key, access code, or usable credential is included.** The application is complete; configuration is intentionally supplied separately by whoever runs it.

## Use the app

1. Optionally enter a course or topic and choose a learning level.
2. Type any educational question and press Enter. Shift+Enter adds a line break.
3. Respond to the tutor's question, request a hint, or ask for a smaller explanation.
4. Optionally attach a PNG, JPEG, or WebP learning image, up to 512 KB, with a text question. An image-capable configured model interprets it; the image appears beside its user message. This app does not generate images.
5. Click **New chat** to clear the server-side conversation and apply new course settings.

Topics are free text. There is no subject catalog. The prompt encourages one focused question per turn, gentle correction and incremental explanations; model compliance and factual accuracy are not guaranteed. The app cannot guarantee correct tutoring in every discipline.

## Reviewer: begin here

**`src/app.js`** is the main request handler. It shows how the browser's question becomes a model request and how a successful reply updates the conversation.

| File | Responsibility |
| --- | --- |
| `public/app.js` | Chat input, attachments, settings, loading and retry UI |
| `src/app.js` | HTTP routes, session access, validation, request/reply workflow |
| `src/tutor.js` | Subject-independent tutoring instructions |
| `src/openai.js` | Actual HTTPS request to OpenAI's Responses API |
| `src/sessions.js` | Expiring in-memory history and rate limits |
| `src/validate.js` | Text, context and attachment validation |
| `src/config.js` | Environment configuration and deployment checks |
| `src/server.js` | Node HTTP server entry point |
| `test/` | Contract and HTTP integration tests with injected providers |

Read [architecture](docs/ARCHITECTURE.md), [review and testing](docs/REVIEW.md), [security and data handling](SECURITY.md), and [AI assistance disclosure](CONTRIBUTIONS.md).

## Verification

```bash
npm run check
npm test
```

At packaging, all **22 automated tests passed**, and the server startup/configuration behavior was checked locally. Tests do not spend API credits. **A live provider response was not verified during preparation because no API credentials were provided.** Follow the live checklist in `docs/REVIEW.md` before recording or claiming a successful live deployment.

## Upload to GitHub

Suggested repository name: **`socraticmind-ai`**.

Suggested description: **General-purpose Socratic tutoring with a secure Node.js backend, OpenAI integration, optional image input, and a responsive chat interface.**

Extract this ZIP and upload the **contents of its `socraticmind-ai` folder** to your repository root. Keep `.github/`, `.env.example`, and `.gitignore`. Never upload your private `.env` file. Do not upload this ZIP as the only file if reviewers need to browse the code.

Alternatively, after creating an empty GitHub repository:

```bash
git init
git add .
git diff --cached
git commit -m "Add general-purpose SocraticMind AI app"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/socraticmind-ai.git
git push -u origin main
```

Replace `YOUR_USERNAME`. Review staged files for secrets before committing. GitHub Actions runs the test suite on pushes and pull requests.

## Hosting

GitHub hosts this source repository. **GitHub Pages cannot run the Node.js backend.** Deploy to a service supporting a Node.js 24 process, or build the included Dockerfile.

Use `npm ci --omit=dev --ignore-scripts` as installation and `npm start` as the start command. Configure privately in the host's environment:

```dotenv
NODE_ENV=production
HOST=0.0.0.0
APP_ORIGIN=https://your-app-domain.example
APP_ACCESS_CODE=a_long_random_reviewer_code_at_least_24_characters
OPENAI_API_KEY=your_own_key
OPENAI_MODEL=your_actual_model_id
```

Use the hosting platform's `PORT`, or leave the default 3000. `APP_ORIGIN` must exactly match the browser origin, with no trailing slash. The HTTPS proxy terminates TLS; production cookies are Secure. Keep one instance for the in-memory session design. The reviewer code is a shared gate, not individual user authentication. Share it privately and never reuse the OpenAI key as the access code.

```bash
docker build -t socraticmind-ai .
docker run --env-file .env -p 3000:3000 socraticmind-ai
```

For Docker, configure the required production environment and HTTPS origin in `.env`. The Dockerfile excludes environment secrets from the image. The Docker build has not been executed as part of preparation.

## Current scope

Implemented: arbitrary course context, real model requests, optional user-supplied images, hints, session history, server-held secrets, error recovery, access-code gate, validation, CSRF/origin checks and bounded request/session limits.

Not implemented: persistent accounts, school SSO, document/PDF ingestion, web retrieval, image generation, teacher dashboards, measured mastery, distributed rate limiting, or school-wide privacy/consent workflows. Session state disappears on server restart. The previous hosted scripted demonstration is separate; generating this source package does not change it.

License: MIT. See `LICENSE`. Review the contribution disclosure and applicable submission rules before publication.
