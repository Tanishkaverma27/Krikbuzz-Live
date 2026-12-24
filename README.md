# Krikbuzz Live
Midnight Stadium · India AI Open · Full Stack Developer

First milestone — a replayable live score demo. Use Node 24. Run npm ci, npm test, npm run build and npm start from the project root. Open http://localhost:3000 in two tabs. Disconnect one tab from the network, wait for a few deliveries and reconnect. Its sequence should catch up to the other tab.

## Architecture
- client/src contains the React match view. Vite builds the client for Express to serve from the same origin as /api and /ws.
- server/src contains the scoring model, storage and HTTP/WebSocket server. One process owns the demo clock. Every 2.5 seconds it persists one event before publishing it.
- tests contains Node contract and scoring tests. GitHub Actions runs them and builds the client on pushes and pull requests.
- Copy .env.example to .env for configuration. Development defaults to data/balls.jsonl. Set MONGODB_URI for the krikbuzz database on a persistent MongoDB instance. Keep credentials out of Git.

## Data model and remaining work
|Collection|Unique key|Contents|
|---|---|---|
|balls|matchId, seq|Game number, innings, delivery, score snapshot, target and event time|
|users|normalized email|Name, password hash, role defaulting to fan|
|matches|matchId|Current game, innings, over and prediction lock version|
|predictions|matchId, game, innings, over, userId|Bucket and settled points|
|chat|message ID|Match, sender, approved text and time|
|commentary|matchId, seq|Generated line and generation status|

Only balls is implemented in this milestone. The demo repeats under the same ID. Game numbers separate prediction rounds and seq never resets. Wides and no-balls add runs without advancing the legal ball counter. This simulator models simple single-run extras only.

## Contract and release checklist
- [x] GET /api/health, GET /api/matches, GET /api/matches/demo/balls?since=0 and /ws?matchId=demo&since=0. Replay is exclusive of since. A single writer publishes into an ordered in-memory log. Subscription and replay execute synchronously so a live event cannot interleave.
- [ ] POST /api/auth/signup and /api/auth/login with bearer tokens. Check admin on POST /api/matches/:id/simulate. Never accept signup role from input.
- [ ] POST /api/matches/:id/predictions and GET /api/matches/:id/leaderboard. Use a transaction checking the same match document updated by the first delivery, including extras. Lock at over start. Settle 0-5, 6-10, 11+ for 10/3/0 points by bucket distance. Aggregate settled results once per prediction.
- [ ] POST /api/matches/:id/chat. Limit each fan to five attempts per rolling ten seconds. Moderate before storing or broadcasting. Return 422 for abuse.
- [ ] Add striker, bowler and dismissal data. Generate commentary asynchronously per committed delivery. POST /api/matches/:id/ask should map intent to allowed queries, render numbers from stored aggregates and refuse unsupported questions.
- [ ] Complete Midnight Stadium screens, Catch Me Up, accessible status and failure states. Cache a dated offline scorecard for the PWA bonus.
- [ ] Verify all contracts, 50 clients and reconnect latency on the deployed URL. Check mobile keyboard and screen-reader navigation. Add public repo and live URLs after verification.

## Scaling
The first constraints are socket buffers, outbound bandwidth and repeated full-history replay. Before large-scale deployment, page replay from indexed storage, bound slow-client queues and resume from the last delivered seq. Use one fenced simulator writer and multiple Redis-connected hubs. Subscribe before reading a high-water mark, replay through that mark and drain buffered events in sequence, dropping duplicates. Recover gaps from MongoDB. Budget LLM calls per delivery, independent of spectator count.
