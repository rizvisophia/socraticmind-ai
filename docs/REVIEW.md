# Review and testing

## Automated checks

Run `npm ci`, `npm run check`, and `npm test` with Node.js 24+. The dependency-free test suite uses Node's built-in runner and HTTP server. There are 22 tests. Provider stand-ins are passed by dependency injection from tests, never enabled by environment configuration or available in the application UI.

Covered behaviors:

- Arbitrary course names and questions reach the provider with no subject routing.
- The first response uses the same actual provider path as later responses.
- Conversation history, reset and transcript restoration work on the backend.
- Missing credentials return configuration_required and never fake a tutor answer.
- Origin, CSRF and reviewer-access checks block invalid requests.
- Session expiration, capacity, request limits and turn caps remain bounded.
- Text/body limits and attachment type/size validation reject bad input.
- User images are forwarded as input_image content and attached to their visible message.
- Successful request-ID replay prevents duplicate provider calls.
- Failed provider requests can be retried without corrupting conversation history.
- Concurrent sends and resets are rejected while a response is pending.
- Static serving cannot expose .env, package files or server source.
- The adapter sends the documented provider payload and reads text/refusal output.
- Incomplete, empty, malformed, network and provider HTTP failures produce safe errors.
- Encrypted reasoning items are preserved for stateless multi-turn requests.

These checks test application behavior and API request/response contracts. They do not establish model accuracy, learning effectiveness, complete prompt-injection resistance, production security or a working provider account.

## Live smoke test (not performed during preparation)

1. Set an actual private OPENAI_API_KEY and compatible OPENAI_MODEL in .env. Restart.
2. Open http://localhost:3000 and confirm that setup-required status disappears.
3. Enter a topic outside the previous demo, such as music theory or literary analysis, and send an original question.
4. Confirm that a generated reply appears. Ask a follow-up referring to the answer and verify continuity.
5. Ask for a hint and a smaller explanation. Assess whether the style is helpful rather than assuming policy compliance.
6. Start a new conversation with another course and verify context resets.
7. With an image-capable model, attach a small learning image and ask a question about it. Confirm a provider response that refers to visible content.
8. Use an invalid credential or model temporarily and confirm a safe error and retained draft. Restore the correct values.
9. Refresh after a successful conversation and confirm the visible transcript is restored within the active session.
10. Before deployment, verify production HTTPS origin, reviewer access code and server secret configuration. Ensure the key never appears in browser requests or static files.

## Review the frontend

The UI accepts arbitrary text and optional images. Course settings are free text plus a learner-level selector, not a topic catalog. Course changes apply at a new conversation. The hint buttons submit real messages. Drafts are retained on failed requests. Output uses textContent, and line breaks are preserved. New chat clears server history; expiration or server restart removes it.

The browser layout has not been inspected in a native browser in this preparation session. HTTP endpoints and startup behavior were tested. No live OpenAI request or Docker build was executed because no provider key or Docker environment was used.
