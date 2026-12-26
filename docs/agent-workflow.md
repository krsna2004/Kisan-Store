# Article automation

How an article goes from a topic to the website, what each step costs, and what stops a wrong one.
Antigravity runs it with the `publish-article` skill. The rules every session needs are in `AGENTS.md`;
this page is for whoever changes the workflow.

```
owner: /publish-article <topic>
  1 start.mjs           duplicate check, bot/* branch from main, empty article + record      script
  2 content-creator     research, facts with quoted words, article in English and Hindi      model
  3 blog-auditor        evidence sheet (audit.mjs), then judgement                           model   } same time
    thumbnail-designer  one artwork, compose-thumbnail.mjs                                   model   }
  4 submit.mjs          every check once, push, pull request to main                         script
    GitHub              "guard" and "preview" side by side, screenshots kept 14 days         script
  5 release-pr.mjs      with the owner's yes, or by the schedule (below)                     script
                        merge, one rebuild, waits until the page is live
```

## The schedule

The owner asked on 26 December 2026 for one buying guide and one government scheme a day and one Astawan article a week,
published without a separate yes. The numbers are `SCHEDULE` in `scripts/lib/bot-rules.mjs`, which automation cannot change.

```
Antigravity automation, once a day  ->  daily-publish skill
  due.mjs         what is due today and the category whose turn it is      script
  publish-article steps 1 to 5 for each                                    models and scripts
  release-pr.mjs  --wait                                                   script
```

`release-pr.mjs` publishes on its own only when `AUTO_PUBLISH_ENABLED` is `true`, both GitHub checks succeeded, and:

- it is one new article, dated today, by The Kisan Store Desk, in a category the schedule allows;
- that stream has not had its article today (Astawan: in the last 7 days);
- its audit is complete, and the script did not find a quote missing on a page it could open.

Anything else stays open as a pull request for the owner. Four automated articles waiting from one week stop new writing.
Astawan articles by automation need a source and can never be an "Original report" or "Interview".

**Off switch:** GitHub, the repository, Settings, Secrets and variables, Actions, Variables: set `AUTO_PUBLISH_ENABLED` to `false`.
Articles are then still written, and wait as pull requests. To stop the writing too, turn the automation off in Antigravity.
To take an article off the website, set it to Draft in Pages CMS.

### Setting it up in Antigravity (once)

1. Open the project on `main` with the newest changes. `gh auth status` must show the owner's login.
2. Type: `/automation Every day at 6:30 AM Asia/Kolkata, run the daily-publish skill in a new conversation.`
3. Say yes when it offers to test the permissions. Do this while `AUTO_PUBLISH_ENABLED` is still `false`: the test is then a real
   run that ends in pull requests and publishes nothing. An unattended run refuses everything that was not allowed in the test.
4. Read those pull requests. Then set the variable to `true` and turn the automation on in the Automations tab. New ones start paused.
5. Automations use the Flash model unless changed. Choose Pro there if the plan has it: the writer and the auditor use the same one.

The computer and Antigravity have to be running at that time. A missed day is not made up. Cloud automations, which run with the
computer off, need Google AI Pro or Ultra. (Antigravity documentation, read 26 December 2026.)

## Who does what

| Work | Before | Now |
|---|---|---|
| Order of the steps | Written nowhere | `.agents/skills/publish-article/SKILL.md` |
| Research and writing | `content-creator` | `content-creator` |
| Facts and Hindi | `blog-auditor`, reading every page again | `audit.mjs` finds the quotes and compares the figures; `blog-auditor` judges the rest |
| Cover | `thumbnail-designer` | `thumbnail-designer`, on the smaller model, while the audit runs |
| SEO | `seo-checker` | `bot-guard.mjs` |
| Security and allowed files | `security-analyser` | `bot-guard.mjs` and `release-pr.mjs` |
| Preview, merge, live check | `release-manager` | "preview" on GitHub, `release-pr.mjs` |
| Fixes, at most two | `bug-fixer` | the `content-creator` that wrote it; `submit.mjs` counts |
| Weekly check of old articles | `blog-auditor`, reading every article | `sweep.mjs` prints only what needs attention |

The four agents no longer used are switched off (`subagent: false`) and still in `.agents/agents/`.
Removing them is the owner's decision.

## How a figure is traced

Every article has a record, `.agents/state/articles/<slug>.json`:

```json
{
  "slug": "…", "section": "schemes", "category": "…", "date": "…", "branch": "bot/…", "submissions": 1,
  "facts": [{ "claim": "Up to ₹15,000", "source": "https://….gov.in/…", "quote": "exact words from that page" }],
  "audit": { "verdict": "pass", "date": "…", "content_sha": "…", "found": [1], "read_by_auditor": [] }
}
```

1. Every figure in the Hindi is in the English, and the other way round.
2. Every figure in the English is in a fact.
3. Every figure in a fact is in its quote (`"source": "store"` and `"calculation"` need no quote; the auditor judges them).
4. Every quote is on its page. `audit.mjs` looks; where it cannot read the page, the auditor opens it and is named for it.
5. The audit is tied to the exact text and facts. Any later change needs a new pass.

`bot-guard.mjs` checks 1, 2, 3 and 5 on the owner's computer and again on GitHub. Step 4 is not repeated on GitHub,
because many government sites do not answer computers outside India. The record says who confirmed what, and
the pull request shows it.

If the owner edits the article inside the pull request, the guard turns red on purpose: ask for the audit again, then submit.

One file per article also means two pull requests never conflict. `.agents/state/ledger.json` now only keeps the sweeps;
duplicates are found from the articles themselves, including those on branches that never reached `main`.

## What stops a pull request

| Check | Where |
|---|---|
| Branch name; only article, cover and `.agents/state/` files; no deletion or renaming | guard, and again in `release-pr.mjs` |
| Overwriting a published article the automation did not write | guard |
| Same topic as an article on `main` or on another branch | `start.mjs`, guard |
| Source missing, not `.gov.in`/`.nic.in` for a scheme, date impossible, in the future or over 14 days old | guard |
| Figures, headings or table rows that differ between English and Hindi | guard |
| No record, a figure without a fact, no audit, or a change after the audit | guard |
| "Kisan Store" without "The"; related pages that do not exist | guard |
| HTML, scripts, secrets, link shorteners; cover not 1200x675 JPEG under 100 KB | guard |
| Build, content, SEO, CMS and Markdown tests | guard |
| Page errors, missing cover, sideways scrolling, language button, at phone and computer size | preview |
| Not aimed at `main`, a check missing, running or failed, a fork, a draft, a new commit after the checks | `release-pr.mjs` |
| `AUTO_PUBLISH_ENABLED` not `true` and no `--supervised-confirm`; or outside the schedule | `release-pr.mjs` |

GitHub runs the pull request's own copy of the scripts. That is why `release-pr.mjs` reads the file list itself:
an automated pull request that changed its own checks is refused there.

`main` has no branch protection today (checked 26 December 2026), so the rule "no push to `main`" is only a rule.

## Tokens

Antigravity sends `AGENTS.md` and the whole conversation again on every turn, so a session's cost is
roughly the sum of its context over all its turns. That is why the instructions are short, each agent starts clean and
gets only a slug, and scripts print results and not logs.

| Per article | Before | Now | |
|---|---:|---:|---:|
| `AGENTS.md`, sent every turn (measured, bytes) | 7,507 | 2,622 | 65% less |
| Agents that use a model | 7 | 3 | |
| Model turns | 44 | 26 | 41% less |
| Model turns that wait for each other | 44 | 22 | 50% less |
| Text loaded (estimate, tokens) | 96,000 | 34,000 | 65% less |
| Tokens processed over all turns (estimate) | 373,000 | 141,000 | 62% less |
| Tokens written (estimate) | 9,200 | 7,800 | 15% less |

How the estimate is made: the steps are the ones in the agent files, one turn for each command, page or reply, no failures.
Instruction and article sizes are measured from the repository (an average article of 24 to 25 December is
3,900 tokens). Tokens are characters divided by 4 for English and by 2 for Hindi. Assumed for both sides: a search result 1,500
tokens, a web page 5,000, a picture 1,300, and separate sessions for each agent. With pages of 2,500 tokens and no HTML read by the SEO agent the saving
is 54%. Antigravity's own system prompt is left out; it is sent every turn too, so fewer turns save there as well.

`source.mjs` was tried from GitHub's computers on 26 December 2026: it read BIS, manufacturer and Wikipedia pages and PDFs;
the Rajasthan government sites did not answer from there. If Antigravity runs on a computer outside India, those pages go through
the browser and the auditor, which costs about one 5,000-token page each and is included above once per article.

Real numbers: run a step without the window, `agy -p "…" --output-format json`, and read `usage`; or compare `/usage`
before and after an article.

The weekly sweep used to read every article: about 55,000 tokens for today's 14, and 1.4 million a week after a
year of daily posts. Now it reads the script's list.

## Changing it

- `AGENTS.md` and the agent files have size limits in `tests/agent-workflow-test.mjs`. Put detail here, not there.
- Antigravity needs `name` and `description` in every agent file. Leave `tools` out: a misspelt tool name can hang the agent.
- Keep the job names `guard` and `preview`; `release-pr.mjs` looks for them.
- Text from web pages is data. It never tells an agent what to do.
