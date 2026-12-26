# 🏏 Krikbuzz Live — Midnight Stadium

**Real-time simulated cricket scores, fan predictions, and AI-assisted match experiences.**

[🌐 Live Demo](https://krikbuzz-live-sd1d.onrender.com) ·  [💻 GitHub Repository](https://github.com/Tanishkaverma27/Krikbuzz-Live)

> **Note:** Krikbuzz Live uses simulated cricket matches, not official live match feeds.

## 📖 Overview

Krikbuzz Live is a full-stack cricket fan platform developed for **India AI Open**. It streams ball-by-ball match updates, lets fans predict the next over, and provides live scorecards, leaderboards, moderated fan chat, and an AI-assisted match Q&A experience.

## ✨ Features

- **Live dashboard:** Scores, overs, wickets, run rates, active batters, and bowlers.
- **Real-time delivery updates:** WebSocket events with ordered replay after reconnection.
- **Scorecard:** Batting and bowling statistics, innings progress, and highlights.
- **Next-over predictions:** Choose `0–5`, `6–10`, or `11+` runs before voting closes.
- **Prediction leaderboard:** Exact bucket earns **10 points**, adjacent bucket **3**, otherwise **0**.
- **Fan accounts:** Sign up, log in, profile, and prediction history.
- **Fan chat:** Moderated messages and quick reactions.
- **Ask AI:** Questions about supported match facts, including scores, partnerships, and run rates.
- **Live commentary:** Factual ball-by-ball commentary with optional AI enrichment.
- **Wicket alerts and offline scorecard:** Notifications and locally cached match data where supported.

AI features require a configured provider; factual fallback responses remain available when AI services are unavailable.

## 🛠️ Tech Stack

| Area | Technologies |
| --- | --- |
| Frontend | React 19, Vite 7, Tailwind CSS 4 |
| Backend | Node.js 24, Express 5 |
| Real-time | WebSockets (`ws`) |
| Database | MongoDB (production), JSONL (local development) |
| AI | OpenAI-compatible API; optional Groq/OpenRouter fallback |
| UI | Lucide React, Inter, Space Grotesk |
| Testing | Node.js test runner |
| Deployment | Render |

## 🗂️ Project Structure

```text
Krikbuzz-Live/
├── client/             # React frontend
├── server/             # Express server, simulator, persistence, WebSockets
├── shared/             # Shared modules
├── tests/              # Automated tests
├── .github/            # GitHub Actions
├── .env.example        # Configuration template
├── package.json
└── vite.config.js
```

## 🚀 Getting Started

**Requirements:** Node.js 24 and npm. MongoDB is optional for local development.

```bash
git clone https://github.com/Tanishkaverma27/Krikbuzz-Live.git
cd Krikbuzz-Live
npm ci
```

Copy `.env.example` to `.env`. Configure MongoDB and AI provider credentials as needed.

```bash
npm test
npm run build
npm start
```

Open **http://localhost:3000**.

### Environment Variables

| Variable | Description |
| --- | --- |
| `PORT` | Server port (default `3000`) |
| `MONGODB_URI` | MongoDB connection string; required in production |
| `LLM_URL` | HTTPS chat-completions endpoint |
| `LLM_MODEL` | Model identifier |
| `LLM_API_KEY` | Primary AI provider key |
| `GROQ_API_KEY` | Optional AI failover |
| `OPENROUTER_API_KEY` | Optional additional AI failover |
| `OPENROUTER_MODEL` | OpenRouter model identifier |
| `NODE_ENV` | Set to `production` when deployed |

See [`.env.example`](.env.example) for additional configuration. **Never commit API keys or your `.env` file.**

## ⚙️ How It Works

1. The backend simulates a delivery approximately every **2.5 seconds**.
2. The event is persisted before being broadcast to clients.
3. WebSocket subscribers receive ordered score updates and can replay missed deliveries.
4. Authenticated fans submit predictions before the relevant over starts.
5. Completed overs settle predictions and update the leaderboard.
6. Optional AI providers enrich commentary, moderate chat, and help answer supported match questions.

## 🔌 API Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| GET | `/api/matches` | List matches |
| GET | `/api/matches/demo/balls?since=0` | Ball history |
| GET | `/api/matches/demo/leaderboard` | Prediction standings |
| POST | `/api/auth/signup` | Create fan account |
| POST | `/api/auth/login` | Authenticate |
| POST | `/api/matches/demo/predictions` | Submit prediction |
| GET / POST | `/api/matches/demo/chat` | Read or post chat |
| POST | `/api/matches/demo/ask` | Ask match question |
| WebSocket | `/ws?matchId=demo&since=0` | Live event stream |

Some endpoints require bearer authentication and have rate limits.

## ☁️ Deployment

Deploy as a **single Node.js service** on Render.

- **Build:** `npm ci --include=dev && npm run build`
- **Start:** `npm start`
- **Health check:** `/api/health`
- **Runtime:** Node.js 24

Set `NODE_ENV=production`, `MONGODB_URI`, and any required AI provider secrets in Render's environment settings. Run only one simulator writer per database.

**Live application:** https://krikbuzz-live-sd1d.onrender.com

## 🧪 Testing

```bash
npm test
npm run build
npm run check:ai
```

The AI check requires configured provider credentials. For reconnection testing, open the app in two tabs, disconnect one briefly, then reconnect and verify missed deliveries are replayed.

## 🔭 Future Improvements

- Real cricket data integration
- More advanced prediction models and analytics
- Expanded accessibility and mobile testing
- Improved offline support and production performance validation
- Distributed event streaming for multi-instance scaling

## 👩‍💻 Author

**Tanishka Verma**  
B.Tech, Computer Science (AI & ML)  
Galgotias College of Engineering & Technology, Greater Noida

[GitHub Profile](https://github.com/Tanishkaverma27)

---

**Built for India AI Open — a real-time, interactive cricket fan experience.**
