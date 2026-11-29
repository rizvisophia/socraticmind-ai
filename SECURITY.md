# Security and privacy scope

This repository provides an inspectable foundation for a small reviewer deployment, not a completed school security/compliance program.

## Built-in controls

- Provider credentials are read only by server modules from environment variables.
- .env files and local credentials are excluded from Git and Docker build context.
- A static-file allowlist serves only the frontend; source and configuration are not web-accessible.
- Session cookies use HttpOnly and SameSite=Strict. Production also uses Secure.
- POSTs require exact Origin and a per-session CSRF token.
- Production startup requires an HTTPS origin and a reviewer access code at least 24 characters long.
- Rate limiting runs before authentication checks. Body size, text length, images, conversations and session count are bounded.
- Server-owned history prevents clients from forging developer messages or earlier assistant replies.
- Request IDs prevent duplicate successful model calls on a retry in the same session.
- Model output is plain text, protected by a strict self-only script CSP.
- Raw provider errors, credentials, conversation content and images are not logged by the application.

## Data handling

Students voluntarily submit messages, optional course context and optional images. The app sends that content and relevant history to OpenAI in order to generate replies. It does not collect names, email addresses, or account records. It must not be described as collecting no data: conversation content itself is data.

History lives in server memory, expires after 30 minutes of inactivity, and disappears on restart. A periodic sweep removes idle expired sessions. A pending provider call is allowed to finish before cleanup. New chat deletes that session's previous conversation. Refresh within the session can restore it. No conversations or images are written to a local database or browser localStorage by this code.

The application sets store=false for Responses application-state storage. This is not a promise of zero retention by OpenAI or by your hosting platform. Review provider policies and infrastructure logs for your deployment. The generated access code is a shared reviewer gate, not individual authentication.

## Before wider use

Add appropriate student privacy/consent workflows, real identity/access controls, content-safety evaluation, independent testing, persistent/shared rate limiting and monitoring. Prompt instructions alone cannot guarantee safe or correct tutoring. Never solicit secret keys or personal identifiers through the chat.

Keep one Node process for this session design. Multiple workers or replicas require a shared session store and request-ID cache. Provider costs require separate account spending controls. Delete any accidentally committed secret from use by rotating it; Git history removal alone does not make a leaked secret safe.
