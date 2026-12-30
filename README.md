# Good Reason

You give it a prospect. It looks for one good reason to write to that person today, proves the reason against its source, and drafts a short email around it. A person reads the draft next to the evidence and decides. If there is no good reason, it says so and writes nothing.

It never sends anything.

It began as a case study on personalised outreach.

## The process

| Step | What happens | Who does it |
| --- | --- | --- |
| 1. Our records | Did they ask us not to write? Are they a customer, a colleague's account, or someone at our own company? Then it stops before it looks anything up. | Code |
| 2. The person | Who is this, and do they still work there? If they moved on, or if several people fit, it asks. | Gemini |
| 3. What's new | News, interviews, job ads and company pages of the last 12 months, with the exact words that matter. It opens each interview and reads all of it. | Gemini |
| 4. Proof | A second Gemini opens each page and copies from it, without knowing the quote. Code compares the two, word for word. If they differ, the finding is out. | Gemini and code |
| 5. The reason | Gemini says what each finding is about. Code holds that against the quote, turns it into points and picks the best one. Under 5 of 10, nothing gets written. | Gemini and code |
| 6. The draft | Gemini writes 50 to 80 words, and says about them only what is in a quote. Code checks every name, number and phrase. A second Gemini reads it as the person who would get it. One rewrite if something is wrong. | Gemini and code |
| 7. Your call | Edit it, ask for changes, approve it or skip it. | You |

The idea behind the split: Gemini is good at reading and writing, so it does that. Whether a quote is real, which reason wins and whether a draft may pass are questions with one right answer, so code answers them, the same way every time. Gemini never sees the points.

### Why each quote is read twice

Google shows Gemini extracts of the pages it finds, and never hands them over to us. So code can't look a quote up by itself, and a quote that Gemini made up would look like any other. That is why a second, fresh Gemini opens the page. It gets the address and the first few words of the quote, never the rest, and copies what follows. If nobody wrote those words, there is nothing to copy. Code only accepts a quote when both readings agree.

The second Gemini also names whoever says those words on the page. Only if that is this person, and there is an "I" or a "we" in the quote, may the email say "you said". Without one, it may be a reporter's sentence about them.

Many news sites shut AI tools out. For those, the second Gemini searches for the page and copies from what Google shows of it. The run page says so under each quote that was checked that way.

### What lets the cheapest model do this

Gemini 3.1 Flash-Lite makes mistakes that bigger models don't, so no question leaves it much room.

- The searches are written out for it, word for word. It only completes two of them.
- When it finds nobody by that name, it has to look a second time.
- Interviews, changes and bad news each have a list of their own to fill, so that none of them gets forgotten.
- While it searches, it only sees extracts of the pages. So each interview gets a question of its own: open the page, read all of it, and copy what shows how the team works. This person's words and the reporter's go into two lists, because with a single one it sometimes left out everything the person said. Code goes on with the four passages that fit our problems best.
- A new interview can hold an old story, such as how things were on someone's first day. So Gemini also has to say which facts are from years ago. Those never become the reason.
- Left alone with a long address, it opened one from memory in a third of all cases. So it is told to use the address letter by letter. If it still goes to another page, nothing from there counts, and the app asks again.
- Asked to check several quotes from one long page, it leaves some of them out. So each quote gets a question of its own.
- It may skip a sentence in the middle of a quote and not say so. If all the other words are on the page, code puts "…" in that place.
- It has to judge every finding by its number, and it can name only sources that exist.
- When it says that a finding is about a problem we solve, it has to point to the words. Code looks for them in the quote, and checks that they have something to do with the problem.
- Code looks for job cuts, breaches and lawsuits as well, because the model misses some.
- The email follows a recipe of four sentences, with one example. It never says where the person said something, because a page may only repeat another one. It says when something happened only if the quote does, because the date of an article is just the day it was printed. The second reader gets its claims with numbers, so it can't object to one that isn't there.
- Depending on the hour, between one request in ten and one in three goes silent. After 3 to 5 seconds the app sends the question again next to the first one, and takes whichever answer comes first.

## Start it

You need Node 26, and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey). The key needs billing, because Google's search isn't part of the free tier.

```bash
npm install
echo "GEMINI_API_KEY=your-key" > .env.local
npm run dev
```

Open http://localhost:3000. There is no database to install: without `DATABASE_URL` the app runs Postgres inside Node and keeps its files in `.data`.

To try it without a key and without cost, run the stand-in for Gemini that the tests use. It plays a fixed set of made-up prospects, listed in `test/fake-gemini/scenarios.ts`.

```bash
npm run fake
GOOGLE_GEMINI_BASE_URL=http://localhost:4010 GEMINI_API_KEY=test npm run dev
```

## Settings

| Variable | Needed | What it does |
| --- | --- | --- |
| `GEMINI_API_KEY` | For new runs | Without it, everything else still works. |
| `DATABASE_URL` | On Vercel | A Postgres database, such as Neon. The tables create themselves. |
| `DAILY_BUDGET_USD` | No | The most all visitors together can spend on Gemini in a day. The default is 10, which is enough for about 50 runs. Every search counts at full price, although Google gives away the first 5,000 of a month. |
| `GEMINI_MODEL` | No | The default is `gemini-3.1-flash-lite`, the cheapest one that can search, open pages and answer in a fixed format. |
| `LOCAL_DATABASE_DIR` | No | Where the local database keeps its files. The default is `.data/postgres`. |

On Vercel: import the repository, add a Neon database under Storage, add the key under Environment Variables, and redeploy.

After that, every change comes as a pull request. GitHub runs the tests on it, and merging it puts it live.

## What it assumes

- **The seller is whoever the Playbook page describes.** It starts with Lab0, which sells to consulting firms that install business software. What we sell, the problems we solve, our proof points and our tone live on the Playbook page. Another team would change that page, not the code.
- **The rep brings a name, and a company or a job.** That is what a prospect list has.
- **Our records stand in for a CRM.** It is a short list in the app that answers the questions a CRM would: may we write to them, and does somebody already do so? The sample records are made up.
- **A no counts for good**, also after a change of job.
- **LinkedIn stays closed.** Reading it by program breaks its rules, so the rep pastes what they see there. Pasted text goes through the same steps, and is marked as pasted.
- **What someone said beats what happened to their company.** The points for that are a judgement, not a measurement. They sit in one table, `src/process/rules/score.ts`, ready to be tuned when there are replies to learn from.
- **News older than 12 months is not a reason to write.** Bad news never is.
- **A reason needs proof, a warning doesn't.** Many news sites don't let AI tools in. So bad news counts for a warning even if nobody could confirm it.
- **What the search found belongs to the one who asked.** [Google's terms](https://ai.google.dev/gemini-api/terms#grounding-with-google-search) say so, and want Google's own search links next to it. So those links are on every run page, a run opens only in the browser that started it, and no code of ours visits the pages.
- **A person sends the email**, from their own mail app.

## What it doesn't do

- It doesn't find email addresses. It shows one only if it is in our records.
- It can't open pages behind a login or a paywall. It only sees what Google shows of them.
- It doesn't write follow-ups. The first email is the hard part, and the one the brief asks for.
- It has no accounts. Each browser gets its own desk, and nobody else can open its runs.

The link is public and every run costs money, so there are three limits: 25 prospects at once, 40 runs a day for each desk, and the daily budget for the whole app.

## Where things are

```
src/process/engine.ts     the seven steps in order, with retries, and saved after each step
src/process/steps/        one file per step: what Gemini is asked, and what code does with the answer
src/process/rules/        the rules in plain code: quotes, points, draft checks, names, dates
src/process/gemini.ts     the only file that talks to Gemini
src/playbook/             the default playbook, the sample records and the example prospects
src/store/                the database
src/app/, src/ui/         the pages
test/                     tests, and the stand-in for Gemini
scripts/live-check.ts     the six examples on a live site, with the real Gemini
```

Every step writes down what it does as events. The live view shows those events while they arrive, and the same events rebuild a finished run later. They are also the record at the bottom of each run: who did what and when, whether that was Gemini, code or the rep, and what each step cost. The browser can be closed at any time, because the run carries on without it.

## Tests

```bash
npm test                          # rules and engine
npm run build && npm run test:e2e # clicks through the built app, on a desktop and a phone
npm run lint
```

They need no key and cost nothing. GitHub runs all three on every pull request, on the same version of Node as Vercel (`.github/workflows/tests.yml`).

The tests say nothing about how well Gemini searches and writes. For that there is a check on a live site:

```bash
node scripts/live-check.ts https://your-site.vercel.app
```

It runs the six examples and prints every search, page, score and draft, with the time and cost of each step. It flags every run that didn't end as expected. All six cost about 60 cents, or a few cents while Google's free searches last.
