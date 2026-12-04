/* AI layer tests — no dependencies, no key, no network.

   node test/ai.test.js

   The point of these tests is the gate, not the model: a proposal only survives
   when the sentence it cites is in the notice, and a deadline only survives when
   that sentence actually carries that month and day. */

const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.join(__dirname, "..");

function load(file, name) {
  const src = fs.readFileSync(path.join(root, file), "utf8");
  return new Function(src + "\nreturn " + name + ";")();
}

const AI = load("ai.js", "AI");
const Engine = load("engine.js", "Engine");

function loadSamples() {
  const src = fs.readFileSync(path.join(root, "data", "ai-samples.js"), "utf8");
  const window = {};
  new Function("window", src)(window);
  return window.AI_SAMPLES || {};
}

function loadNotices() {
  const src = fs.readFileSync(path.join(root, "data", "notices.js"), "utf8");
  const window = {};
  new Function("window", src)(window);
  return window.NOTICES || [];
}

const SAMPLES = loadSamples();
const NOTICES = loadNotices();
const RURAL = NOTICES.filter((n) => n.id === "rural-2027")[0];

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    console.error("\n✗ " + name);
    console.error("  " + (e && e.message));
    process.exitCode = 1;
  }
}
function eq(a, b, msg) {
  assert.deepStrictEqual(a, b, msg);
}

/* ---------- reading what the model said ---------- */

test("parseProposal reads plain JSON", () => {
  const p = AI.parseProposal('{"deadline":"2026-12-10","documents":[{"name":"참가신청서","quote":"참가신청서"}]}');
  eq(p.deadline, "2026-12-10");
  eq(p.documents.length, 1);
});

test("parseProposal strips a code fence and surrounding prose", () => {
  const p = AI.parseProposal('여기 결과입니다.\n```json\n{"amount":"1억 3,500만원"}\n```\n감사합니다.');
  eq(p.amount, "1억 3,500만원");
});

test("parseProposal tolerates a trailing comma", () => {
  const p = AI.parseProposal('{"deadline":"2026-12-10",}');
  eq(p.deadline, "2026-12-10");
});

test("parseProposal refuses text with no JSON", () => {
  assert.throws(() => AI.parseProposal("죄송하지만 공고문이 필요합니다."), /no_json_object/);
});

test("extractText reads a Responses API payload", () => {
  const payload = { output: [{ type: "message", content: [{ type: "output_text", text: '{"a":1}' }] }] };
  eq(AI.extractText(payload), '{"a":1}');
});

test("extractText reads output_text and chat completions", () => {
  eq(AI.extractText({ output_text: "hello" }), "hello");
  eq(AI.extractText({ choices: [{ message: { content: "hi" } }] }), "hi");
});

test("extractText refuses an empty payload", () => {
  assert.throws(() => AI.extractText({}), /no_text_in_response/);
});

/* ---------- the quote gate ---------- */

test("a quote is accepted when the words match, whatever the whitespace", () => {
  assert.ok(AI.quoteInText("신청기간: 2026. 11. 13.(금) ~ 2026. 12. 10.(목) 18:00", RURAL.text));
  assert.ok(AI.quoteInText("2026.  12.  10.(목)\n18:00", RURAL.text));
});

test("a quote of three characters or less is not evidence", () => {
  assert.ok(!AI.quoteInText("참가", RURAL.text));
});

test("a deadline is accepted only when the quoted sentence carries its month and day", () => {
  assert.ok(AI.deadlineSupported("2026-12-10", "2026. 12. 10.(목) 18:00"));
  assert.ok(AI.deadlineSupported("2026-12-10", "2026. 11. 13.(금) ~ 2026. 12. 10.(목) 18:00"));
  assert.ok(AI.deadlineSupported("2026-12-10", "12. 10. 마감"));
  // the right line, the wrong date: the opening day is not the deadline
  assert.ok(!AI.deadlineSupported("2026-12-10", "2026. 11. 13.(금)"));
  // a year in the quote must agree with the year in the value
  assert.ok(!AI.deadlineSupported("2027-12-10", "2026. 12. 10.(목) 18:00"));
});

test("verify keeps what it can trace and drops what it cannot", () => {
  const proposal = {
    deadline: "2026-12-10",
    deadline_quote: "2026. 12. 10.(목) 18:00",
    amount: "135,000,000",
    amount_quote: "총 1억 3,500만원",
    eligibility: [
      { condition: "농촌 기반", quote: "농촌에 기반을 두고 농촌 지역의 유무형 자원을 활용하여 사업을 운영하는 창업자" },
      { condition: "청년", quote: "만 39세 이하 청년만 신청할 수 있습니다" }
    ],
    documents: [
      { name: "참가신청서", quote: "참가신청서" },
      { name: "추천서", quote: "소속 기관장 추천서 1부" }
    ]
  };
  const v = AI.verify(proposal, RURAL.text);
  eq(v.kept.deadline.value, "2026-12-10");
  eq(v.kept.amount.value, "135,000,000");
  eq(v.kept.conditions.length, 1);
  eq(v.kept.documents.length, 1);
  eq(v.dropped.map((d) => d.field).sort(), ["documents", "eligibility"]);
});

/* ---------- the merge ---------- */

test("the recorded Adaption draft agrees with the rule engine on the deadline", () => {
  const parsed = Engine.parse(RURAL.text);
  const merged = AI.merge(parsed, SAMPLES["rural-2027"].raw, RURAL.text);
  const dl = merged.crosscheck.filter((c) => c.field === "deadline")[0];
  assert.ok(dl, "deadline should be cross-checked");
  eq(dl.same, true);
  eq(merged.dropped.length, 0);
});

test("a document the rule engine's dictionary missed is added", () => {
  const parsed = Engine.parse(NOTICES.filter((n) => n.id === "smartcity-ai")[0].text);
  const merged = AI.merge(parsed, SAMPLES["smartcity-ai"].raw, NOTICES.filter((n) => n.id === "smartcity-ai")[0].text);
  const names = merged.addedDocs.map((d) => d.name);
  eq(names, ["법정대리인 동의서"]);
  // a longer name for a document the rules already list is a refinement, not an addition
  const refine = merged.notes.filter((n) => n.kind === "refine").map((n) => n.value);
  eq(refine, ["사업자등록증 또는 고유번호증 사본"]);
});

test("a draft never adds a document the rules already list", () => {
  const parsed = Engine.parse(RURAL.text);
  const merged = AI.merge(parsed, SAMPLES["rural-2027"].raw, RURAL.text);
  eq(merged.addedDocs, []);
  const suites = merged.notes.filter((n) => n.field === "documents" && n.kind === "same").map((n) => n.value);
  assert.ok(suites.includes("참가신청서"), JSON.stringify(merged.notes));
});

test("a draft that fills a field the rules left empty is applied", () => {
  const parsed = Engine.parse(RURAL.text);
  parsed.deadline = null;
  const merged = AI.merge(parsed, SAMPLES["rural-2027"].raw, RURAL.text);
  eq(merged.applyDeadline, "2026-12-10");
  eq(merged.filled.filter((f) => f.field === "deadline").length, 1);
});

test("a conflicting deadline is shown as a conflict, never applied", () => {
  const parsed = Engine.parse(RURAL.text);
  parsed.deadline = "2026-12-11";
  const merged = AI.merge(parsed, SAMPLES["rural-2027"].raw, RURAL.text);
  const dl = merged.crosscheck.filter((c) => c.field === "deadline")[0];
  eq(dl.same, false);
  eq(merged.applyDeadline, null);
});

test("the gate fixture loses exactly the three invented claims", () => {
  const parsed = Engine.parse(RURAL.text);
  const merged = AI.merge(parsed, SAMPLES["rural-2027-gate"].raw, RURAL.text);
  const fields = merged.dropped.map((d) => d.field + ":" + d.value).sort();
  eq(fields, ["deadline:2026-11-16", "documents:추천서", "eligibility:만 39세 이하 청년"]);
  eq(merged.addedDocs, []);
});

/* ---------- the request shape ---------- */

test("the Adaption request goes to /api/v1/responses with the spec as instructions", () => {
  const url = AI.endpointFor("adaption", "");
  eq(url, "https://api.adaptionlabs.ai/api/v1/responses");
  const body = AI.bodyFor("adaption", "qwen3.5-397b", RURAL.text);
  eq(body.model, "qwen3.5-397b");
  assert.ok(body.instructions.indexOf("그대로 복사한") > 0);
  eq(body.input, RURAL.text);
  eq(body.store, false);
});

test("an OpenAI-compatible endpoint gets the chat shape", () => {
  const url = AI.endpointFor("compatible", "https://api.example.com");
  eq(url, "https://api.example.com/v1/chat/completions");
  const body = AI.bodyFor("compatible", "some-model", "공고문");
  eq(body.messages[0].role, "system");
  eq(body.messages[1].content, "공고문");
});

test("the prompt carries the notice and the schema", () => {
  const prompt = AI.buildPrompt(RURAL.text);
  assert.ok(prompt.indexOf("출력 스키마") > 0);
  assert.ok(prompt.indexOf("2027년 농촌창업 경진대회") > 0);
});

console.log("ai tests: " + passed + " passed" + (process.exitCode ? ", with failures above" : ""));
