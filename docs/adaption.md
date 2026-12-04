# How NoticeLine uses the Adaption credits

SLAY HACKS 2026 participants were given $500 in Adaption platform credits. This
note records what was done with the account, what the model actually returned,
and why the app is built the way it is. It is written so the numbers and the
answers can be checked rather than taken on trust.

## The account

| | |
|---|---|
| Account | `qkrrkdhzdl@gmail.com` (Google sign-in), created through the SLAY HACKS referral link |
| Balance at the time of writing | **1,500 credits ($1,500)** — the free plan's 1,000 plus the 500 SLAY HACKS participant grant |
| Card on file | none; nothing was purchased |
| What was run | two hosted-model calls from Adaption's own chat (`adaptionlabs.ai/app/chat`) |

Adaption is a data-and-training platform: Adaptive Data turns PDFs, sheets and
JSON into training sets, AutoScientist trains and evaluates a model, and the
platform also serves hosted models through an OpenAI-shaped Responses API
(`POST https://api.adaptionlabs.ai/api/v1/responses`, model id e.g.
`qwen3.5-397b`). For NoticeLine only the last part is used at runtime; the
training side is where the rest of the credits would go.

## What the model is asked to do

The model is not asked for a verdict. It is asked for the same fields the rule
engine extracts, each with the sentence it came from, and nothing else:

```
너는 한국 지원사업 공고문 판독기다. 아래 공고문에서 지정한 필드만 뽑아 JSON 하나로만 출력하라.
...
1) 모든 값에는 공고문에서 "그대로 복사한" 문장(quote)을 붙인다. 문장을 그대로 복사할 수 없으면
   그 필드는 null로 둔다. 추측 금지.
2) deadline은 YYYY-MM-DD 형식. 접수 마감일만 넣는다(발표·심사 일정 제외).
...
출력 스키마:
{"deadline":null,"deadline_quote":null,"amount":null,"amount_quote":null,
 "apply_method":null,"apply_quote":null,"judging":null,"judging_quote":null,
 "eligibility":[],"documents":[]}
```

The exact instruction string lives in `ai.js` (`SPEC`), so the app and this note
cannot drift apart.

## What it actually returned (2026-12-04)

Two of the nine sample notices were run. Both answers are stored verbatim in
`data/ai-samples.js`.

**2026 국가시범도시 AI 아이디어·기술 공모전** (`smartcity-ai`)

* deadline `2026-12-14`, quote `접수기간: 2026. 11. 16.(월) ~ 2026. 12. 14.(월) 18:00`
  — the same date the rule engine picks, from a range written without a year.
* amount `1,000만원`, quote `총 1,000만원. Track 01 대상 1점 100만원, …`
* three eligibility conditions with quotes (Track 01 open to anyone, under-14
  needs a guardian's consent, Track 02 is for organisations).
* three documents: 법정대리인 동의서, 사업자등록증 또는 고유번호증 사본, 아이디어 제안서.

The interesting result is the document the rule engine's dictionary never had:
**법정대리인 동의서**, which appears only inside a sentence about who may enter.

**2027년 농촌창업 경진대회** (`rural-2027`)

* deadline `2026-12-10` from the quote `2026. 12. 10.(목) 18:00` — again the
  right end of a range, and again the same date the rules chose.
* amount `135,000,000` from the quote `총 1억 3,500만원`: the model normalised
  the number while the notice writes it in 억/만원. The app keeps the published
  notation as the value and shows the model's number only as a reference.
* seven documents, including two variants the rule engine lists by a shorter
  name (`사실증명` vs `사실증명(사업자등록사실여부)`), which the app treats as
  refinements rather than additions.

Nothing was edited afterwards. In particular no output was "fixed" to make the
demo look better; the amount normalisation above is the model's own habit and is
handled by the app, not papered over.

## Why the gate exists

An LLM asked for quotes will mostly quote, and occasionally confabulate a
sentence that reads exactly like the notice. The first run is evidence for the
first half; `data/ai-samples.js` keeps a deliberately wrong draft
(`rural-2027-gate`) as evidence for the second — it claims a deadline of
2026-11-16 with a sentence that is not in the notice, invents a 청년-only
eligibility rule, and adds a 추천서 nobody asked for. The app drops all three and
prints "버림 3건" with the reason. `test/ai.test.js` asserts exactly that.

So the pipeline in `ai.js` is:

```
proposal ──▶ parse (fence, prose, trailing comma tolerated)
          ──▶ quote in text?  (whitespace-normalised substring, ≥ 4 chars)
          ──▶ deadline: does the quote carry that month and day (and year)?
          ──▶ merge: fill empty fields, add unknown documents, list new conditions
          ──▶ never overwrite a rule value; disagreement is shown as a conflict
```

## What a further credit budget would buy

Not used yet, in order of what would help most:

1. **Adaptive Data on a real notice corpus.** Uploading a few dozen public
   notices as PDF/HTML and letting Adaption produce an instruction set of
   `notice → fields + quote` pairs would give a much larger evaluation set than
   the nine samples here.
2. **AutoScientist on those pairs.** A small fine-tuned model that emits the
   same JSON schema could beat the hosted general model on layout-heavy notices,
   and its checkpoint can be downloaded and run offline.
3. **A regression set from the gate.** Every dropped proposal is a labelled
   negative; a few hundred of them would make the "does it confabulate" question
   measurable instead of anecdotal.

## Reproducing

* The page: <https://qkrrkdhzdl-arch.github.io/noticeline/> → paste a notice →
  *기록된 응답 보기* (shows a recorded answer) or *프롬프트 복사* and run it
  yourself.
* The checks: `node test/ai.test.js`.
* The API path: endpoint `https://api.adaptionlabs.ai`, path `/api/v1/responses`,
  model `qwen3.5-397b`, `Authorization: Bearer <key>`, body
  `{model, instructions, input, temperature: 0, store: false}`. The key is read
  from the page's own field and never written anywhere.
