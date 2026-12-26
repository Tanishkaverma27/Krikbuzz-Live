# Krikbuzz Live
Midnight Stadium · India AI Open · Full Stack Developer

Live score demo with fan accounts, next-over predictions and live standings, chat, commentary and match Q&A. Use Node 24. Run npm ci, npm test, npm run build and npm start from the project root. Open http://localhost:3000 in two tabs. Disconnect one tab from the network, wait for a few deliveries and reconnect. Its sequence should catch up to the other tab.

## Architecture
- client/src contains the React match view. Vite builds the client for Express to serve from the same origin as /api and /ws.
- server/src contains the scoring model, storage and HTTP/WebSocket server. One process owns the demo clock. Every 2.5 seconds it persists one event before publishing it.
- tests contains Node contract and scoring tests. GitHub Actions runs them and builds the client on pushes and pull requests.
- Copy .env.example to .env for configuration. Development defaults to JSONL files under data/. Set MONGODB_URI for the krikbuzz database on a persistent MongoDB instance. Keep credentials out of Git.

## Data model and remaining work
|Collection|Unique key|Contents|
|---|---|---|
|balls|matchId, seq|Game number, innings, delivery, score snapshot, target and event time|
|users|normalized email (_id)|Name, password hash, role defaulting to fan|
|matches (derived)|matchId|Current game, innings and over from the final ball|
|predictions|matchId, game, innings, over, userId|Bucket and display name. Points are derived from completed overs|
|chat|message ID|Match, sender, approved text and time|
|commentary|seq|Verified model selection for a delivery|
|summaries|seq|Innings headline and three ranked highlights|

Balls, users and predictions are persisted. Approved messages and model-selected commentary are persisted too. The demo repeats under the same ID. Game numbers separate prediction rounds and seq never resets. Wides and no-balls add runs without advancing the legal ball counter. This simulator models simple single-run extras only.

## Fan accounts
Use Log in or Sign up in the header from any tab. Guests can view scores, commentary, chat, standings and highlights, ask match questions and preview a prediction. Posting and locking picks require a fan account. Logging in never submits a prediction automatically. Select the avatar for My profile, My predictions or Log out.

GET /api/matches/demo/me uses the bearer session to return only the signed-in fan's profile, stats and prediction history. Pending overs have null points and runs. Accuracy is exact hits divided by settled picks across all demo games. Rank follows the public leaderboard order. Guest questions are limited to 10 per 10 seconds per IP and signed-in questions to 15 per 10 seconds per account. Provider limits still apply.

## Contract and release checklist
- [x] GET /api/health, GET /api/matches, GET /api/matches/demo/balls?since=0 and /ws?matchId=demo&since=0. Replay is exclusive of since. A single writer publishes into an ordered in-memory log. Subscription and replay execute synchronously so a live event cannot interleave.
- [x] POST /api/auth/signup and /api/auth/login return opaque bearer tokens. Logout invalidates the token. Sessions expire after 24 hours or restart. Passwords are salted and hashed with scrypt. New signups always become fans. To provision an admin, the database operator must set role to admin on an existing user record while the server is stopped. Restart and sign in again. POST /api/matches/demo/simulate adds one delivery for admins.
- [x] POST /api/matches/demo/predictions accepts innings, one-based over and bucket (0-5, 6-10, 11+). GET /api/matches/demo/leaderboard includes next, the open window. The first delivery including a wide closes that over. An innings-ending partial over counts. Fans score 10/3/0 by bucket distance. Scores accumulate across games. Append &updates=1 to the WebSocket query for leaderboard events.
- Run one server instance. A pending key reserves a pick before asynchronous writes and the simulator closes admission while persisting a ball. MongoDB also enforces unique prediction IDs. Local development uses JSONL files. Multiple writers require transactional locking before scaling.
- [x] POST /api/matches/demo/chat with bearer token and text. Five attempts per rolling ten seconds per account. Blocked text gets 422 and excess attempts get 429. GET on the same route returns up to 50 approved messages.
- [x] POST /api/matches/demo/ask with question. Supported prompts include “Who is the top scorer?”, “How many sixes?”, “Target?”, “Runs needed?”, “Run rate?” and “Last ball?”. The highest scorer spans both innings of the current game. Boundary counts cover the current innings. Extras never count as batter runs. Unsupported wording and unavailable stats can be refused.
- [x] While you were away totals missed events when reconnecting in the same open tab. It counts extras and wickets across the gap. This is a calculated recap.
- [ ] Verify the locally tested offline scorecard on the hosted URL. Complete a screen-reader walkthrough.
- [ ] Verify all contracts, 50 clients and reconnect latency on the deployed URL. Check mobile keyboard and screen-reader navigation. Add public repo and live URLs after verification.

## Model setup
Copy .env.example to .env in the project root. Set LLM_URL to the full HTTPS endpoint for an OpenAI-compatible chat completions provider, LLM_MODEL to an enabled model ID, and LLM_API_KEY to your server-side key. Restart npm start. Never commit .env. Every delivery is saved and broadcast with a factual line immediately. The first delivery uses a single commentary request. Later requests group up to six deliveries and flush early at innings end. The model selects a separate grounded line per sequence number. Only valid choices are applied. The earliest delivery can wait about 12.5 seconds plus provider latency for enrichment. Incomplete batches at shutdown, malformed replies and outages retain basic commentary. At innings end the model ranks three facts and selects a headline from verified options. A scorecard recap is used if the model is unavailable. The last two summaries appear on Live and Scorecard. Ask also covers remaining balls, required rate, current partnership, last complete over and match leaders for wickets and sixes.

### Quota planning
At a 2.5 second cadence, full-day coverage needs roughly 5,760 batch requests plus partial batches and summaries. LLM_COMMENTARY_LIMIT (default 400) and GROQ_COMMENTARY_LIMIT (60) limit automated requests per route during each 24-hour process window, including summaries. They reset on restart and do not track external usage. These defaults cannot cover a full day. Set limits according to actual capacity and cost. Chat and questions are outside these local budgets but still share provider quotas. A provider 429 pauses new AI requests for at least a minute, respecting longer Retry-After headers. This does not reset the provider quota. Scorecard questions still work. Exact previously AI-approved chat messages may be reused for ten minutes in memory. During a provider 429 or its cooldown, only exact matches to a closed set of greetings and cricket reactions can additionally be posted as server-owned preset text. These reactions are labelled separately from AI decisions. New free text remains held until moderation is available. Check quotas and costs before enabling it.

The server sends only the relevant ball and allowed phrases, the supported question and verified responses, or a chat message to the provider. The model selects constrained wording for commentary and answers. The backend rejects any other output. The score goes out before commentary. A timeout preserves factual fallback text. Chat moderation fails closed with 503 on malformed responses or provider failures. Without credentials, development uses basic keyword filtering and scorecard templates. Set NODE_ENV=production on the host to disable unmoderated chat when settings are absent. Model tests use a stub. Verify real provider access, moderation, latency and quotas before submission.

## Scaling
The first constraints are socket buffers, outbound bandwidth and repeated full-history replay. Before large-scale deployment, page replay from indexed storage, bound slow-client queues and resume from the last delivered seq. Use one fenced simulator writer and multiple Redis-connected hubs. Subscribe before reading a high-water mark, replay through that mark and drain buffered events in sequence, dropping duplicates. Recover gaps from MongoDB. Budget LLM calls per delivery, independent of spectator count.

Run `npm run check:ai` before starting the server. This makes up to six checks using synthetic match and chat data, without creating accounts or storing messages. A missing configuration exits before contacting the provider. An HTTP 429 means the provider is rate limiting requests. Passing this check does not guarantee enough quota for the always-live simulator.

## Midnight Stadium
Use Live for the current over, Scorecard for batting and bowling figures, Predict to enter the next over, Fan chat to talk and Ask AI for supported questions such as “Which match is happening?”. This is a simulation. The five bowlers rotate in a fixed order by over. Each simulated wicket is attributed to the bowler. Wides and no-balls are one-run extras without bat runs in this model.

For an offline check, open the built app on localhost or HTTPS, wait for live scores and service worker installation, then go offline and reload. Open Scorecard to see the last saved game and timestamp. Local storage keeps the latest game’s deliveries. The service worker caches static files only. Reconnect to resume live scores. For missed-ball summaries, keep the same tab open without reloading.

## Deploy one server
Use Node 24 from the repository root. Build with `npm ci --include=dev && npm run build`. Start with `npm start`. Use /api/health for the health check. The same process serves the React UI and the WebSocket endpoint. Keep one simulator per database. Stop the local process before starting the hosted one. Avoid overlapping processes during redeployment.

Set NODE_ENV=production, MONGODB_URI, LLM_API_KEY, LLM_MODEL and LLM_URL in the host's private environment. Production startup requires MongoDB. Use a dedicated database user with readWrite on krikbuzz, and allow the host's outbound addresses in Atlas. Never upload your .env file. The server prints a confirmation after writing its first ball.

On local networks with SRV resolution problems, KRIKBUZZ_DNS in .env can specify a working network DNS resolver for this Node process. Leave it blank on the host. Remove or update the override if you change networks.

### Optional Groq failover
Set GROQ_API_KEY only if you want to send match questions, delivery facts and chat text to Groq when the primary service is unavailable. Leave the original LLM settings unchanged. Groq uses openai/gpt-oss-20b. Both providers have independent quotas. On HTTP 429 the affected route is paused for at least a minute. A successful primary response, including a moderation block, is final. The backup also handles timeouts, network failures and HTTP 5xx. If neither provider is available, free text still needs moderation. Run npm run check:ai to see which provider responds to each check. Do not commit .env.

## Live match tools
- The live view shows the two active batters and the next bowler in the simulator rotation. The watching counter counts connected demo WebSockets, so separate tabs count separately. Earlier balls expand for the current game. The countdown counts legal balls remaining in the current over. Any first delivery of the predicted over closes it.
- The leaderboard response and updates keep the cumulative leaderboard and add matchBoard for the current game. Personal profile ranks remain cumulative.
- Momentum compares the last five overs (including the current over) against a first-innings benchmark of 9 runs per over or the chase's required rate. The batting share starts at 50, adds 5 points per run per over above pace, subtracts 6 per wicket, scales the difference over the first 12 legal balls and clamps it to 5–95. It measures recent form only. The optional AI pick uses one verified sentence from the latest batch, labelled by over. This adds no separate AI call.
- Ask by voice uses browser speech recognition when available. Your browser may send audio to its recognition service. Review or edit the transcript before pressing Ask. Text input works without microphone permission.
- Wicket alerts use the service worker, Web Push and authenticated GET/POST /api/matches/demo/alerts. Use HTTPS or localhost, sign in, then enable Wicket alerts on Live. One subscription per fan is active for the current game only. Turn it off with the same button. Logout, the final delivery or a server restart clears the server subscription. VAPID keys are process-local. No separate push key configuration is required. Browser permissions, push provider availability and an active simulator are required. Test on a supported device by backgrounding the tab after opting in, waiting for a wicket, and verifying that the score and batter match the feed.

### AI quota diagnostics
GROQ_MODEL is optional and defaults to openai/gpt-oss-20b. If your Groq account has capacity for openai/gpt-oss-120b, set GROQ_MODEL=openai/gpt-oss-120b to select it instead. This uses the same endpoint and key. Check the account's actual limits and pricing first. A different model does not guarantee fresh quota. Run npm run check:ai once with the simulator stopped. The check stops on an exhausted provider chain and reports a suggested retry delay when available. Set GROQ_COMMENTARY_LIMIT=0 to reserve Groq for interactive questions and chat while testing. This disables automatic Groq highlights and commentary, so use a sufficient allowance for live evaluation.

### Conserving AI quota

Local npm start skips automatic AI calls when no match WebSocket is connected. Balls, scorecard lines and factual recaps continue. The first new ball after an idle period requests commentary immediately. Set NODE_ENV=production on the host so unattended matches also request AI commentary. A daily 429 without a usable retry header pauses that provider for 15 minutes before another attempt. Only the provider controls the quota reset.

Optional third route after the primary and Groq: set both OPENROUTER_API_KEY and OPENROUTER_MODEL (an enabled chat model slug from https://openrouter.ai/models) in the server environment. This can send questions, verified answers and chat text to OpenRouter and its model providers and may incur costs. OPENROUTER_COMMENTARY_LIMIT defaults to 0 to reserve the route for interactive requests. Set a positive 24-hour process budget to allow automatic commentary and summaries there too. The synthetic check uses interactive calls even when automatic calls are disabled. Leave both credentials blank to disable this route.

Use `npm run check:ai -- --openrouter` to test only OpenRouter with the six synthetic checks. This consumes provider requests and bypasses automatic commentary budgets for the check only.

Set OPENROUTER_FALLBACK_MODEL to a distinct OpenRouter model ID ending in `:free` to enable a second route. Leave blank to disable. Review provider data policies first because chat and questions can reach either provider. For example, liquid/lfm-3-1.7b:free may retain prompts and outputs for training. Both models share one key, daily allowance and local automatic commentary budget. Explicit daily and minute quota errors pause both. Upstream 429s pause the affected route for at least 60 seconds, respecting longer Retry-After values. Timeouts, server errors and empty or truncated replies pause that OpenRouter route for 30 seconds. An explicit chat block is final. Cooldowns are in memory. A new check process starts fresh. The OpenRouter-only check also uses this fallback and may consume extra requests.

Append `--quick` to the OpenRouter check to test only the single commentary request. Each model attempted can count toward usage. Liquid LFM3-1.7B free has a 12-second timeout and a 2,048-token ceiling except for commentary batches, which request minimal reasoning and allow up to 4,096 tokens. Truncated answers are always rejected.

Run `npm run check:ai -- --openrouter --batch` to isolate six-ball commentary in one batch. Each attempted route can consume a request. Liquid receives ordered outcomes and optional insight choices. The server maps each style index to verified wording for that ball. A zero commentary budget still excludes OpenRouter from automatic match commentary.

Use `npm run check:ai -- --fallback --batch` to send just one synthetic six-ball batch directly to the configured free OpenRouter fallback. No primary models are contacted. This diagnostic bypasses the automatic commentary budget. If truncated, reported completion and reasoning token counts appear when available.
