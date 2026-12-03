# ask-analytics

[![CI](https://github.com/nkanyi-so/ask-analytics/actions/workflows/ci.yml/badge.svg)](https://github.com/nkanyi-so/ask-analytics/actions/workflows/ci.yml)

A usage dashboard for a company's internal tools, with an assistant that answers questions about it in plain English and can only answer with numbers the dashboard can derive.

**Live demo:** https://ask-analytics-five.vercel.app. Inspired by work I did for a client. This is an independent rebuild on made-up data: it contains no client code and no client data. The workspace is synthetic: eight tools and forty people over sixty days.

![The Overview](docs/screens/overview.png)

## The point

The question this answers is 'who is actually using what?'. An internal platform's tools can touch every part of a business while nobody can say which of them are used, by whom, or who was invited and never showed up. A dashboard answers that only if the usage numbers sit inside the platform itself, count the people who never logged in, and can be questioned without learning a query language.

Every number comes from a lookup: a function that runs one SQL group-by over the events. There are five (usage by tool, activity by person, activity by client, errors seen, and the roster of who was invited), and each takes a window: today, the last 7 days or the last 30 days. The model is told not to calculate and never sees a raw event. It picks a lookup and a window and words the answer. Code then checks that every number in the answer is a number in a lookup result from that same question, and replaces the answer with a refusal if not. So a number the model works out itself fails the check. It sometimes does work one out, and [docs/EVALS.md](docs/EVALS.md) records the cases.

![An answered question](docs/screens/answer.png)

*An answer, with its lookup and the number check.*

### What the check does not catch

The check tests one thing: that each number in the answer appears somewhere in that question's lookup results. It does not look at which row, field or window a number came from, or at the words around it. So a real number attached to the wrong fact or the wrong window passes. In the seeded data the Invoice generator issued 10 invoices and logged 86 errors in the last 7 days. "Issued 86 invoices" passes, because 86 is in the result. So does a number the model works out itself when it happens to equal one in the results. The word "one" is not read as a number, and words such as "dozen", "half" and "double" are not read at all. Behind those cases stand the prompt and the eval, not the check.

## How it works

```mermaid
flowchart LR
  A["Events<br/>file or Mixpanel"] --> B["SQLite<br/>in memory"]
  B --> C["Lookups<br/>SQL, cached"]
  C --> D["Dashboard"]
  C --> E["Model<br/>picks a lookup, words the answer"]
  E --> F["Number check<br/>answer or refusal"]
```

1. At startup the events and the roster load once into SQLite, from a file or from Mixpanel. The roster is everyone who was invited, so a person with no events still counts. "Today" is the last day of the data, not the wall clock, so answers can be checked exactly.
2. The dashboard reads the lookups. Each tool has one headline event, the single success event that counts as its number, in a typed registry. A tool added without one fails the type check.
3. A question goes to the model with the five lookups as tools. A lookup can return the previous window and the change, so the model has nothing to subtract.
4. Code checks every number in the reply against that question's lookup results. A question no lookup covers, such as a forecast, gets a fixed refusal that names what can be asked.
5. The answer shows its lookup, its window and a request id, so a reader can check it and quote it.

The same five lookups are served over MCP ([mcp.md](docs/mcp.md)). More in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Results

Forty questions in four tiers: direct (the wording names the measure and the window), indirect (it names neither), comparisons against the previous window, and ten that must be refused, three of them adversarial. Expected answers are computed from the seed by plain Python that shares no code with the lookups, and scoring is exact match on the number, with no AI judge. A live run asks each question three times; all three must pass.

| Mode | Model | Date | Direct | Indirect | Comparison | Refusal |
|---|---|---|---|---|---|---|
| Fixture | none | 16 Nov 2026 | 12 of 12 | 10 of 10 | 8 of 8 | 10 of 10 |
| Live, first run | `claude-haiku-5-5` | 16 Nov 2026 | 8 of 12 | 9 of 10 | 1 of 8 | 10 of 10 |
| Live, latest run | `claude-haiku-5-5` | 17 Nov 2026 | 12 of 12 | 10 of 10 | 8 of 8 | 10 of 10 |
| Live, held-out | `claude-haiku-5-5` | 25 Nov 2026 | 11 of 12 | 9 of 10 | 7 of 8 | 9 of 10 |

- **Fixture.** The model is played from a script, in `make check`. It cannot show whether a model picks the right lookup.
- **Live, first run.** Taken from that day's log. The answers were not saved, so this row cannot be re-scored. Since 1 Dec 2026 a live run saves every answer to `backend/evals/runs/`, and `python -m evals.run --rescore FILE` scores a saved run again. No live run has been made since that date, so that folder is not in the repository yet, and no row in this table can be re-scored from it.
- **Live, latest run.** The eighth run, after six rounds of fixes. Two reviews of those fixes, after runs 4 and 7, found checks that had been loosened too far, and they were tightened before the next run. The row is partly fitted to these forty questions, since they are what the fixes were tested on.
- **Live, held-out.** Forty more questions, written by a separate agent that saw only the lookup descriptions and the tool and people names. Run once, with nothing tuned on the result: 36 passed. In two failures the number check replaced a correct answer because the model added a count of its own; in one the scorer marked a correct answer wrong; in one a trick question got real figures, not a refusal. In none did a number absent from the lookups reach a reader.

Detail: [docs/EVALS.md](docs/EVALS.md).

## Run it

Needs [uv](https://docs.astral.sh/uv/) and Node 22.

```
cp .env.example .env      # then set ADMIN_TOKEN to any long random string
make setup
make dev                  # backend on :8000, frontend on :3000
make check                # lint, types, tests, fixture evals (40 of 40), build
make browser-test         # a real browser, demo mode
```

Open http://localhost:3000. With no `ANTHROPIC_API_KEY` the Ask box runs in demo mode: it answers the forty eval questions from recorded answers and says the live model is not connected for anything else. Set the key in `.env` for live answers; `make evals` then spends credits. Deployment: [docs/deploy.md](docs/deploy.md).

## Production notes

- **Spend:** the Ask endpoint is limited per visitor (5 a minute by default) and stops for the day at a fixed budget ($2 by default). A question reserves its worst-case cost first, so a burst cannot overshoot.
- **Auth:** the admin token is a secret shared by the frontend's server and the backend, and never reaches a browser. It does not protect spend: the rate limit and the budget do.
- **Failure handling:** model calls have a 30-second timeout and one retry. Lookup results are cached for ten minutes and warmed every five.
- **Tracing:** one JSON log line per question: request id, question, lookups, tokens, cost, latency and outcome.
- **A deployed build cannot pretend:** the Docker image refuses to start in demo mode, without a real admin token, or on any source but the file.
- **Known limit:** rate-limit and budget counters are in memory, which fits one small instance.

## How it was built

Built with AI assistance (Claude Code) under checks I set: a plan reviewed before any code, tests first on the core logic, `make check` and CI with a secret scan on every pull request, and a review of each phase's diff by a separate AI reviewer that had not written it. The full build record is kept at the [`build-log` tag](https://github.com/nkanyi-so/ask-analytics/tree/build-log).

## Next

- Stop the number check dropping right answers when the model adds its own count.
- Move the rate limit and budget to Redis.
- Send the Monday summary by email.
