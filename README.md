# Good Reason

You give it a prospect. It looks for one good reason to write to that person today, proves the reason against its source, and drafts a short email around it. A person reads the draft next to the evidence and decides. If there is no good reason, it says so and writes nothing.

It never sends anything.

Built for the Zamp case study, problem statement 3 (personalised outreach).

## The process

| Step | What happens | Who does it |
| --- | --- | --- |
| 1. Our records | Did they ask us not to write? Are they a customer, a colleague's account, or someone at our own company? Then it stops before it looks anything up. | Code |
| 2. The person | Who is this, and do they still work there? If they moved on, or if several people fit, it asks. | Claude |
| 3. What's new | News, interviews, job ads and company pages of the last 12 months, with the exact words that matter. | Claude |
| 4. Proof | Each quote has to be on its page, word for word. If it isn't, the finding is out. | Code |
| 5. The reason | Claude says what each finding is about. Code turns that into points and picks the best one. Under 5 of 10, nothing gets written. | Claude and code |
| 6. The draft | Claude writes 50 to 80 words, and says about them only what is in a quote. Code checks every name, number and phrase. A second Claude reads it as the person who would get it. One rewrite if something is wrong. | Claude and code |
| 7. Your call | Edit it, ask for changes, approve it or skip it. | You |

The idea behind the split: Claude is good at reading and writing, so it does that. Whether a quote is real, which reason wins and whether a draft may pass are questions with one right answer, so code answers them, the same way every time. Claude never sees the points.

## Start it

You need Node 22.18 or newer, and a Claude API key.

```bash
npm install
echo "ANTHROPIC_API_KEY=your-key" > .env.local
npm run dev
```

Open http://localhost:3000. There is no database to install: without `DATABASE_URL` the app runs Postgres inside Node and keeps its files in `.data`.

To try it without a key and without cost, run the stand-in for Claude that the tests use. It plays a fixed set of made-up prospects, listed in `test/fake-claude/scenarios.ts`.

```bash
npm run fake
ANTHROPIC_BASE_URL=http://localhost:4010 ANTHROPIC_API_KEY=test npm run dev
```

## Settings

| Variable | Needed | What it does |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | For new runs | Without it, everything else still works. |
| `DATABASE_URL` | On Vercel | A Postgres database, such as Neon. The tables create themselves. |
| `DAILY_BUDGET_USD` | No | The most all visitors together can spend on Claude in a day. The default is 10. |
| `CLAUDE_MODEL` | No | The default is `claude-opus-5-6`. |
| `LOCAL_DATABASE_DIR` | No | Where the local database keeps its files. The default is `.data/postgres`. |

On Vercel: import the repository, add a Neon database under Storage, add the key under Environment Variables, and redeploy.

After that, every change comes as a pull request. GitHub runs the tests on it, and merging it puts it live.

## What it assumes

- **The seller is Zamp and the buyers run finance or operations.** What we sell, the problems we solve, our proof points and our tone live on the Playbook page. Another team would change that page, not the code.
- **The rep brings a name, and a company or a job.** That is what a prospect list has.
- **Our records stand in for a CRM.** It is a short list in the app that answers the questions a CRM would: may we write to them, and does somebody already do so? The sample records are made up.
- **A no counts for good**, also after a change of job.
- **LinkedIn stays closed.** Reading it by program breaks its rules, so the rep pastes what they see there. Pasted text goes through the same steps, and is marked as pasted.
- **What someone said beats what happened to their company.** The points for that are a judgement, not a measurement. They sit in one table, `src/process/rules/score.ts`, ready to be tuned when there are replies to learn from.
- **News older than 12 months is not a reason to write.** Bad news never is.
- **A reason needs proof, a warning doesn't.** Many news sites don't let AI tools in. So bad news counts for a warning even if only its headline could be read.
- **A person sends the email**, from their own mail app.

## What it doesn't do

- It doesn't find email addresses. It shows one only if it is in our records.
- It can't read PDFs, pages behind a login, or pages that need JavaScript to show their text.
- It doesn't write follow-ups. The first email is the hard part, and the one the brief asks for.
- It has no accounts. Each browser gets its own desk, and a link to a run can be opened by whoever has it.

The link is public and every run costs money, so there are three limits: 25 prospects at once, 40 runs a day for each desk, and the daily budget for the whole app.

## Where things are

```
src/process/engine.ts     the seven steps in order, with retries, and saved after each step
src/process/steps/        one file per step: what Claude is asked, and what code does with the answer
src/process/rules/        the rules in plain code: quotes, points, draft checks, names, dates
src/process/claude.ts     the only file that talks to Claude
src/playbook/             the default playbook, the sample records, the example prospects, and recorded runs
src/store/                the database
src/app/, src/ui/         the pages
test/                     tests, and the stand-in for Claude
scripts/live-check.ts     the six examples on a live site, with the real Claude
```

Every step writes down what it does as events. The live view shows those events while they arrive, and the same events rebuild a finished run later. They are also the record at the bottom of each run: who did what and when, whether that was Claude, code or the rep, and what each step cost. The browser can be closed at any time, because the run carries on without it.

## Tests

```bash
npm test                          # rules and engine
npm run build && npm run test:e2e # clicks through the built app, on a desktop and a phone
npm run lint
```

They need no key and cost nothing. GitHub runs all three on every pull request, on the version of Node.js that Vercel gives new projects (`.github/workflows/tests.yml`).

The tests say nothing about how well Claude searches and writes. For that there is a check on a live site:

```bash
node scripts/live-check.ts https://your-site.vercel.app
```

It runs the six examples and prints every search, page, score and draft, with the time and cost of each step. It flags every run that didn't end as expected. It spends a few dollars each time. With `--keep`, those runs also become the ones that every new desk starts with, so that a first visit shows real results.
