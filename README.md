# TwinGuard: Digital Twin Cyber-Safety Challenge

A clue-based browser challenge with server-validated answers and a saved leaderboard. Teams investigate fictional digital-twin incidents, inspect evidence, and enter solutions to unlock each level.

## Local development

Requirements: Node.js 20 or newer.

```powershell
npm install
npm run db:migrate:local
npm run dev
```

In a second terminal, serve the frontend:

```powershell
python -m http.server 8000 --directory public
```

Open [http://localhost:8000](http://localhost:8000). Local browser requests use the Worker at `http://127.0.0.1:8787`.

## Publish the frontend to GitHub Pages

1. Push this repository to GitHub with the default branch named `main`.
2. In **Settings > Pages**, choose **GitHub Actions** as the build and deployment source.
3. The included workflow publishes the `public` folder after pushes to `main`.

The site uses relative asset paths, so it works at a repository Pages URL.

## Deploy the score API and database to Cloudflare

1. Authenticate Wrangler with `npx wrangler login`.
2. Create a D1 database named `twinguard` with `npm run db:create`.
3. Copy the database ID from the command output into `wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
4. Apply the schema with `npm run db:migrate:remote`.
5. Set `ALLOWED_ORIGIN` in `wrangler.toml` to the exact GitHub Pages origin once known (for example, `https://owner.github.io`).
6. Deploy the API with `npm run deploy:api`.
7. Put the deployed Worker URL in `public/config.js`, replacing `YOUR-WORKER`.
8. Push the config change to GitHub Pages.

`EVENT_ID` identifies the challenge, and `EVENT_TIME_ZONE` sets the calendar used for daily leaderboard buckets. The configured zone is `Europe/Helsinki`: each day's board starts fresh at Helsinki midnight, each nickname can submit once per day, and the 15-team limit applies per day. Runs stay credited to the day they started, even if they finish after midnight. Earlier submissions remain in D1 and are not deleted; only the current day's scores appear on the leaderboard.

## Game and scoring

The three investigations cover an unreliable sensor, a suspicious account session, and a mismatched software update. Teams inspect incident logs and system evidence, then type the solution into the investigation terminal. The final incident includes a fingerprint comparison and a longer release-decision task that asks teams to order containment, evidence preservation, trusted retrieval and verification, safe testing, recovery checks, and conditional approval. The answer service checks each response and unlocks the next task only when it is correct. There are no multiple-choice answer lists.

Each of eight correct tasks is worth 50 points, for a maximum of 400. Every wrong submission deducts 10 points and adds 20 seconds to the team's adjusted time. Teams may reveal one hint per task; the final release-decision task has two sequential hints. Each hint reveal deducts 15 points and adds 30 seconds. The leaderboard ranks by score, then by lowest adjusted time. The Worker checks answers, records wrong submissions and hint use, and calculates the score and elapsed-plus-penalty time. D1 stores the team nickname, current run progress, score, elapsed time, penalties, final adjusted time, and counts of wrong answers and hints, but never stores the typed answers.

If a team reloads or leaves before finishing, it can enter the same nickname to resume its active run and timer.

Use team nicknames only. The leaderboard prevents duplicate nicknames and validates scoring, but it does not verify a team's identity. The incidents are fictional and do not connect to real digital twins, accounts, devices, or networks.

`npm run db:migrate:remote` applies all D1 schema migrations, including investigation-run tracking, hint and score fields, and the task-index range required by the eight-task game, before deploying the Worker.

## Tests

```powershell
npm test
```
