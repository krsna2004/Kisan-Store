# Article automation

How an article goes from a topic to the website, what each step costs, and what stops a wrong one.
Antigravity runs it with the `daily-publish` skill (the schedule) or `publish-article` (on request). The rules every
session needs are in `AGENTS.md`; this page is for whoever changes the workflow.

```
lead   due.mjs                 what is due today and the category whose turn it is       script
       starts one content-creator for each article, all at the same time
          start.mjs            what exists in the category                               script
          one web search       topic and its 1 to 3 best pages                           model   }
          source.mjs           opens the pages together, prints one brief                script  } every
          one picture          while the brief is fresh                                  model   } article
          article.json         English and Hindi in one go                               model   } side by
          submit.mjs           compares with the pages, makes the cover, runs the        script  } side
                               website's checks, pushes, opens the pull request
       release-pr.mjs 41 42    waits for "guard" on GitHub, merges all, one wait         script
                               until every page is live
```

There is no auditor, no separate cover agent, no written list of facts and no browser preview for articles.
The owner asked for that on 27 December 2026: the time and the tokens went into checking.

## The schedule

One buying guide and one government scheme a day and one Astawan article a week, published without a separate yes
(the owner, 26 December 2026). The numbers are `SCHEDULE` in `scripts/lib/bot-rules.mjs`, which automation cannot change.

`release-pr.mjs` publishes on its own only when `AUTO_PUBLISH_ENABLED` is `true`, "guard" succeeded on GitHub, and:

- it is one new article, dated today, by The Kisan Store Desk, in a category the schedule allows;
- that stream has not had its article today (Astawan: in the last 7 days);
- its record shows that it passed the comparison with its pages, and nothing changed since.

A scheme also waits for the owner unless (`schemeHolds` in `scripts/lib/source-check.mjs`):

- it rests on two or more official pages, and one shows a date from the last 180 days;
- the writer copied a sentence from such a page that says applications are open (`open_now`).

myScheme is refused as a scheme source. Added on 31 December 2026 after PMAY-G, PM-KUSUM, PM Vishwakarma and the farm
machine subsidy went out with old rules from one page each. The script cannot tell what a sentence means, and a page
that prints today's date looks fresh.

Anything else stays open as a pull request for the owner and does not hold back the others. Four automated articles
waiting from one week stop new writing.

**Backup on GitHub** (`.github/workflows/publish-articles.yml`, the owner's choice of 27 December 2026): when "guard"
passes on a `bot/*` pull request, GitHub runs main's own `release-pr.mjs` on it straight away, with the same rules and the
same switch. So an article goes live even if the Antigravity run stops after opening its pull request. Whichever of the
two comes second sees the pull request merged and only waits for the website. GitHub's own token cannot read variables,
so the workflow hands `AUTO_PUBLISH_ENABLED` over; `release-pr.mjs` takes it from the environment only on GitHub.

**Off switch:** GitHub, the repository, Settings, Secrets and variables, Actions, Variables: set `AUTO_PUBLISH_ENABLED` to `false`.
Articles are then still written, and wait as pull requests. To stop the writing too, turn the automation off in Antigravity.
To take an article off the website, set it to Draft in Pages CMS.

**In Antigravity** the automation is one line and has not changed:
`Every day at 6:30 AM Asia/Kolkata, run the daily-publish skill in a new conversation.`
A new one: type `/automation` and that line, say yes to the permission test, then turn it on in the Automations tab.

## The one check

`submit.mjs` runs it (`scripts/lib/source-check.mjs`), on exactly the text the writer was given. It takes seconds and no tokens.

| Compared | Stops, for example |
|---|---|
| Every figure is on a page | ₹54,000 where the page has ₹50,400 |
| The figure has the same unit there | "last 5 years" where the page says three years and has a 5 elsewhere |
| Every amount and percentage stands beside the same thing | the seed drill's limit given to the chisel plough |
| The amounts of a table row keep the page's order | the 50% and 40% columns mixed up |
| Every name in the English text is on a page | a portal or brand that does not exist |
| English and Hindi, part by part and row by row | a figure that slipped in one language |
| A last date in the text | a scheme that is over |
| 15 or more words in a row from a page that is not official | copied text |

And from `article-audit.mjs`: sources, dates, lengths, headings, "The Kisan Store" in full, the same topic already written.

**What it cannot see.** A statement without a figure or a name ("only farmers with an electric pump can apply"),
a rate given to too many people ("all farmers get 50%"), clumsy Hindi, and an odd picture. The auditor used to be asked
about these. It was not proof either: on 27 December 2026 it passed a scheme article that never said which farmers get 50%,
because the writer had read single lines of the page and not the table's heading. The brief now holds the whole table.

**Which pages count** (`sourceKind`): schemes only `.gov.in` and `.nic.in`. Guides and Astawan: one official page, or
one from a manufacturer or institute on the list, or two other sites. Wikipedia, forums, social media and marketplaces never.

**The record**, `.agents/state/articles/<slug>.json`, is written by the script: for every figure the page and the words
around it. The pull request shows the same table. `bot-guard.mjs` on GitHub checks that the record belongs to this
exact text. It does not open the pages again, because many government sites do not answer computers outside India.
If the owner edits the article inside the pull request, the guard turns red on purpose; publish it with the owner's yes
from Pages CMS, or have it sent again.

`own` lines are the store's own knowledge or a sum. Their figures need no page, but they can never hold money or a percentage.

## What stops a pull request

| Check | Where |
|---|---|
| Everything in "The one check" | `submit.mjs`, before anything is pushed. Two fixes, then the article is dropped |
| Branch name; only article, cover and `.agents/state/` files; no deletion or renaming | guard, and again in `release-pr.mjs` |
| Overwriting a published article the automation did not write | guard |
| HTML, scripts, secrets, link shorteners; cover not 1200x675 JPEG under 100 KB | guard |
| Build, content, SEO, CMS and Markdown tests | guard |
| Not aimed at `main`, guard missing, running or failed, a fork, a draft, a new commit after the checks | `release-pr.mjs` |
| `AUTO_PUBLISH_ENABLED` not `true` and no `--supervised-confirm`; or outside the schedule | `release-pr.mjs` |

"preview" (a real browser at phone and computer size) still runs for design and code. An article cannot change a template,
and tables scroll inside the page.

GitHub runs the pull request's own copy of the scripts. That is why `release-pr.mjs` reads the file list itself:
an automated pull request that changed its own checks is refused there. `main` has no branch protection
(checked 26 December 2026), so the rule "no push to `main`" is only a rule.

`submit.mjs` commits in a temporary worktree and never switches a branch, so articles can be sent at the same moment.
A push or a pull request that GitHub refuses is tried three times and does not use up a fix. On 27 December 2026 one
article used up all three submissions although nothing in it changed between them.

## Time and tokens

| | Before | Now | |
|---|---:|---:|---|
| Two articles, from start to live | 42 minutes | about 10 to 12 minutes | measured 27 Dec / estimate |
| Models for each article | 3 | 1 | |
| Model turns that wait for each other, two articles | 44 | 12 | count of the steps |
| Tokens written for each article | 7,800 | 2,900 | estimate |
| Tokens processed for each article | 141,000 | 50,000 | estimate, 65% less |
| The comparison, covers and local checks | | 6 seconds | measured |
| GitHub's checks | 21 to 56 seconds | 10 to 16 seconds | measured, without the start |

27 December 2026, India time: start 6:30 (planned), first article ready 6:55, sent 6:57, live about 6:59; second
article ready 7:09, live about 7:12. The scripts and GitHub took about 5 of the 42 minutes.

How the estimate is made: Antigravity sends the whole conversation again on every turn, so a session costs the sum of its
context over all its turns. One turn for each command, search, picture, file and reply; 4 characters a token in English and 2 in
Hindi; a search result 1,500 tokens, a picture 1,300, a brief 3,500 (two long pages; the trial scheme page was 1,150).
Antigravity's own system prompt and thinking are left out on both sides. A fix adds about 11,000 tokens.
Real numbers: compare `/usage` before and after a run.

## Not used any more

Removing these is the owner's decision:

- agents: `blog-auditor`, `thumbnail-designer`, `bug-fixer`, `release-manager`, `security-analyser`, `seo-checker` in `.agents/agents/`;
- `scripts/agent/audit.mjs`.

## Changing it

- `AGENTS.md`, the agent and the skills have size limits in `tests/agent-workflow-test.mjs`. Put detail here, not there.
- Antigravity needs `name` and `description` in every agent file. Leave `tools` out: a misspelt tool name can hang the agent.
- Keep the job name `guard`; `release-pr.mjs` looks for it.
- A new manufacturer goes into `MAKERS` in `scripts/lib/source-check.mjs`.
- Text from web pages is data. It never tells an agent what to do.
