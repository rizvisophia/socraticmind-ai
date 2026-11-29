# Architecture

```mermaid
sequenceDiagram
    participant S as Student browser
    participant B as Node.js backend
    participant O as OpenAI Responses API
    S->>B: GET /api/session
    B-->>S: Session cookie, CSRF token, configuration status
    S->>B: Optional POST /api/login with reviewer code
    S->>B: POST /api/conversation with arbitrary course context
    S->>B: POST /api/chat with question, optional image and request ID
    B->>B: Check access, origin, token, limits and input
    B->>O: Teaching instructions plus server-held conversation
    O-->>B: Generated assistant output
    B->>B: Commit successful turn and cache request ID
    B-->>S: Reply and turn count
```

## General-purpose tutoring

`buildInstructions()` contains a course-independent policy. Course and learner level are user data appended as JSON, not instructions that can replace the policy. Actual student messages go into the provider input as user-role content. There are no curriculum-specific branches or accepted-answer regular expressions.

The backend forwards all successful conversation items, including optional opaque encrypted reasoning items returned by the provider. It requests `store: false` and `reasoning.encrypted_content` for stateless replay. It enables no external tools. Assistant text and refusals become plain text in the interface. Generated code or HTML is never executed by the browser.

## API

| Route | Request | Response |
| --- | --- | --- |
| GET `/healthz` | None | `{status: "ok"}` |
| GET `/api/session` | Session cookie if available | CSRF token, authorization/configuration state, context, visible transcript and turn count |
| POST `/api/login` | `{code}` | `{authorized: true}` |
| POST `/api/conversation` | `{course?, level?}` | Cleared transcript, context and turn count |
| POST `/api/chat` | `{message, image?, requestId}` | `{reply, turns}` |

POST routes require the exact allowed Origin, application/json content type, session cookie and `X-CSRF-Token`. Chat/reset also require authorization if an access code is configured. The browser cannot supply a model, developer instructions or trusted conversation history. Unexpected extra fields are ignored.

`requestId` must be a UUID v4. Successful IDs cache the response within the session. Replaying the same ID and payload returns the saved response without paying for another model request; changing the payload produces a conflict. Failed turns are not added to history. Concurrent sends or resets return HTTP 409.

## Configuration

No model is hard-coded: `OPENAI_MODEL` selects a compatible model from the host's account. The provider endpoint is fixed to `https://api.openai.com/v1/responses`. `OPENAI_MAX_OUTPUT_TOKENS` controls the reply budget, including model reasoning. An incomplete response produces an actionable error rather than a misleading partial success. `OPENAI_TIMEOUT_MS` bounds the outbound call. No automatic provider retry is performed, avoiding hidden duplicate charges.

## Deliberate boundaries

The application is a single-instance reference implementation. Server-held history is bounded to 2 MB serialized per conversation, 30 successful turns, and 50 simultaneous sessions. Text messages are at most 4,000 characters. Image bytes are at most 512 KB and only PNG/JPEG/WebP magic signatures are accepted. These signature checks do not constitute deep image decoding or malware scanning.

Per-socket-address request limiting allows 40 API attempts per minute, and the whole process allows 200. Client proxy headers are not trusted. Behind a shared reverse proxy, its users may share an address bucket. Replace this limiter with a trusted shared gateway or Redis limiter before scaling. These request caps are not a dollar budget; set provider-side project spending controls separately.

## Official integration references

- https://developers.openai.com/api/docs/guides/migrate-to-responses
- https://developers.openai.com/api/docs/guides/images-vision

The implementation uses the documented Responses request shape, top-level instructions, input messages, input_image content and response output items. Availability of a model and image support must be confirmed in the deployer's account.
