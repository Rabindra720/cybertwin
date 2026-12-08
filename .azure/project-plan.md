# Digital Twin Cyber-Safety Challenge

## Goal

Publish a free, browser-based defensive cybersecurity activity. Teams play independently on their own devices and can view the saved leaderboard after they submit.

## User experience

- Teams enter a nickname and investigate three fictional incidents.
- Each level presents a system dashboard, multiple evidence records, and a task requiring a typed solution; no multiple-choice options are shown.
- The levels cover an unreliable sensor feed, suspicious privileged access, and an unverified software update.
- Correct answers unlock the next task and level. The final update investigation includes a fingerprint comparison and a longer decision task requiring an ordered, evidence-based release response.
- Each of eight completed tasks is worth 50 points, for a 400-point maximum. A wrong answer deducts 10 points and adds 20 seconds. Each task has one hint, except the final release-decision task, which has two sequential hints; each reveal deducts 15 points and adds 30 seconds.
- The leaderboard ranks by score, then lowest adjusted completion time. The server validates answers, records mistakes and hint use, calculates scores and penalties, and saves results; it does not store typed answers. The daily board uses the `Europe/Helsinki` calendar day; each run is credited to its start day, including runs completed after midnight. Earlier submissions remain stored but are not shown on the current day's board.
- Teams can revisit the static site later and open the event leaderboard.
- Each daily leaderboard is limited to 15 teams. Nicknames are unique within the day.

## Architecture

- **Frontend:** Plain HTML, CSS, and JavaScript hosted on GitHub Pages. Use relative asset paths so repository Pages URLs work.
- **Score API:** Cloudflare Worker using ordinary HTTPS requests; no persistent WebSocket connection or live session synchronization.
- **Persistence:** Cloudflare D1 stores event ID, team nickname, current run progress, wrong-answer and hint-use counts, per-level scores, elapsed time, penalties, final time, and submission time. Do not store typed answers or personal data.
- **Event separation:** Configure an `EVENT_ID` for the challenge and an `EVENT_TIME_ZONE` for daily leaderboard partitioning.
- **Deployment:** Deploy `public/` to GitHub Pages and deploy the Worker plus D1 schema through Wrangler.

## Privacy and safety

- Collect only a team nickname and challenge progress/results. Do not request participant names, emails, or accounts.
- Validate nicknames and every typed answer on the server. Calculate scores and penalty-adjusted times on the server, not from client-submitted totals.
- Keep the API CORS origin restricted to the published Pages origin before the event.
- Scenarios remain fictional and defensive; do not connect to real systems or provide attack instructions.
- The public leaderboard is an informal event scoreboard, not an identity-verified contest.

## Acceptance criteria

1. The static game loads correctly from a GitHub Pages repository URL.
2. Each team can complete all three interactive levels on its own device without live synchronization.
3. Each level requires evidence inspection and correct typed solutions before the next task unlocks.
4. Every wrong answer adds the configured time penalty, calculated and stored by the server.
5. Scores remain available after the team closes its browser and appear on a refreshed leaderboard.
6. The leaderboard ranks score first and adjusted time second, without showing personal data or answer text.
7. The API supports up to 15 team submissions per event.
