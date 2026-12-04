/* NoticeLine AI draft layer.

   The rule engine stays the judge. A language model is allowed to propose
   values, and nothing it proposes is shown as a fact until the sentence it
   cites is found in the notice the user pasted. A proposal whose quote is not
   in the text is thrown away and counted, not softened into a guess.

   That order matters: an AI draft is useful because it reads the paragraphs
   the regex skipped, and it is safe only because the browser checks it.

   AI.verify() and AI.merge() are pure functions, so they are testable without
   a network or a key (test/ai.test.js). AI.call() is the only part that leaves
   the browser. */

const AI = (function () {
  var PROVIDERS = {
    adaption: {
      id: "adaption",
      label: "Adaption",
      base: "https://api.adaptionlabs.ai",
      api: "responses",
      path: "/api/v1/responses",
      model: "qwen3.5-397b"
    },
    compatible: {
      id: "compatible",
      label: "OpenAI-compatible",
      base: "",
      api: "chat",
      path: "/v1/chat/completions",
      model: ""
    }
  };

  /* The instruction the model gets. Short on purpose: it asks for the fields
     the rule engine already knows, plus the sentence for each, and forbids
     everything else. */
  var SPEC = [
    "너는 한국 지원사업 공고문 판독기다. 아래 공고문에서 지정한 필드만 뽑아 JSON 하나로만 출력하라. 설명, 인사, 코드펜스 금지.",
    "",
    "규칙:",
    "1) 모든 값에는 공고문에서 \"그대로 복사한\" 문장(quote)을 붙인다. 문장을 그대로 복사할 수 없으면 그 필드는 null로 둔다. 추측 금지.",
    "2) deadline은 YYYY-MM-DD 형식. 접수 마감일만 넣는다(발표·심사 일정 제외).",
    "3) 금액은 원 단위 표기를 유지한다.",
    "4) eligibility는 [{condition, quote}] 배열. 자격·대상·제한·지역·업력·학적 관련만.",
    "5) documents는 [{name, quote}] 배열. 제출서류만.",
    "",
    "출력 스키마:",
    "{\"deadline\":null,\"deadline_quote\":null,\"amount\":null,\"amount_quote\":null,\"apply_method\":null,\"apply_quote\":null,\"judging\":null,\"judging_quote\":null,\"eligibility\":[],\"documents\":[]}",
    "",
    "공고문:"
  ].join("\n");

  function buildPrompt(text) {
    return SPEC + "\n" + String(text || "").trim();
  }

  /* ---------- reading the model's answer ---------- */

  // Responses API (Adaption, OpenAI /v1/responses) or chat completions.
  function extractText(payload) {
    if (!payload || typeof payload !== "object") throw new Error("empty_response");
    if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text;
    if (Array.isArray(payload.output)) {
      var out = [];
      payload.output.forEach(function (item) {
        (item && Array.isArray(item.content) ? item.content : []).forEach(function (part) {
          if (!part) return;
          if (typeof part.text === "string") out.push(part.text);
          else if (typeof part.content === "string") out.push(part.content);
        });
      });
      if (out.length) return out.join("\n");
    }
    if (Array.isArray(payload.choices) && payload.choices.length) {
      var msg = payload.choices[0].message || payload.choices[0].delta || {};
      if (typeof msg.content === "string") return msg.content;
      if (Array.isArray(msg.content)) {
        return msg.content.map(function (p) { return (p && p.text) || ""; }).join("\n");
      }
    }
    if (typeof payload.content === "string") return payload.content;
    throw new Error("no_text_in_response");
  }

  // A model can wrap JSON in a fence or add a sentence despite being told not to.
  function parseProposal(raw) {
    if (raw && typeof raw === "object") return normalizeProposal(raw);
    var s = String(raw == null ? "" : raw).trim();
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    var start = s.indexOf("{");
    var end = s.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("no_json_object");
    var body = s.slice(start, end + 1);
    var parsed;
    try { parsed = JSON.parse(body); }
    catch (e) {
      // A trailing comma is a common near miss; try once before giving up.
      try { parsed = JSON.parse(body.replace(/,\s*([}\]])/g, "$1")); }
      catch (e2) { throw new Error("invalid_json"); }
    }
    return normalizeProposal(parsed);
  }

  function normalizeProposal(p) {
    var out = {
      deadline: str(p.deadline),
      deadline_quote: str(p.deadline_quote || p.deadlineQuote),
      amount: str(p.amount),
      amount_quote: str(p.amount_quote || p.amountQuote),
      apply_method: str(p.apply_method || p.applyMethod),
      apply_quote: str(p.apply_quote || p.applyQuote),
      judging: str(p.judging),
      judging_quote: str(p.judging_quote || p.judgingQuote),
      eligibility: [],
      documents: []
    };
    (Array.isArray(p.eligibility) ? p.eligibility : []).forEach(function (e) {
      if (!e) return;
      out.eligibility.push({ condition: str(e.condition || e.name), quote: str(e.quote || e.source) });
    });
    (Array.isArray(p.documents) ? p.documents : []).forEach(function (d) {
      if (!d) return;
      if (typeof d === "string") out.documents.push({ name: str(d), quote: str(d) });
      else out.documents.push({ name: str(d.name), quote: str(d.quote || d.source) });
    });
    return out;
  }

  function str(v) {
    if (v == null) return "";
    if (typeof v === "string") return v.trim();
    if (typeof v === "number") return String(v);
    return "";
  }

  /* ---------- checking a proposal against the notice ---------- */

  // Whitespace is the only thing forgiven: the model re-wraps lines, it does not
  // get to change words. Curly quotes are folded because they are the same quote.
  function norm(s) {
    return String(s == null ? "" : s)
      .replace(/[\u2018\u2019\u201B]/g, "'")
      .replace(/[\u201C\u201D\u201F]/g, '"')
      .replace(/\s+/g, " ")
      .trim();
  }

  var MIN_QUOTE = 4;

  function quoteInText(quote, text) {
    var q = norm(quote);
    if (q.length < MIN_QUOTE) return false;
    return norm(text).indexOf(q) >= 0;
  }

  // Dates as a Korean notice writes them: 2026. 12. 10. / 2026-12-10 / 12. 10.
  function datesIn(quote) {
    var q = norm(quote), out = [], m;
    var full = /(\d{4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/g;
    while ((m = full.exec(q))) out.push({ y: +m[1], mo: +m[2], d: +m[3] });
    // Mask the full dates, or their month/day halves are read a second time
    // as year-less dates and the year check is lost.
    var masked = q.replace(full, function (s) { return new Array(s.length + 1).join("#"); });
    var short = /(?:^|[^\d])(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?:[^\d]|$)/g;
    while ((m = short.exec(masked))) out.push({ y: null, mo: +m[1], d: +m[2] });
    return out.filter(function (x) { return x.mo >= 1 && x.mo <= 12 && x.d >= 1 && x.d <= 31; });
  }

  function isoParts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(iso));
    return m ? { y: +m[1], mo: +m[2], d: +m[3] } : null;
  }

  // The value has to be supported by the quote, not just accompanied by it:
  // the quote must contain that month and day (and that year when it states one).
  function deadlineSupported(iso, quote) {
    var p = isoParts(iso);
    if (!p) return false;
    return datesIn(quote).some(function (x) {
      return x.mo === p.mo && x.d === p.d && (x.y === null || x.y === p.y);
    });
  }

  function verifyDeadline(proposal) {
    if (!proposal.deadline) return { ok: false, reason: "empty" };
    if (!isoParts(proposal.deadline)) return { ok: false, reason: "not_iso" };
    if (!deadlineSupported(proposal.deadline, proposal.deadline_quote)) return { ok: false, reason: "quote_date_mismatch" };
    return { ok: true };
  }

  /* What survives. Nothing is decided here about the rule engine's own values;
     merge() does that. */
  function verify(proposal, text) {
    var p = normalizeProposal(typeof proposal === "string" ? parseProposal(proposal) : (proposal || {}));
    var kept = { deadline: null, amount: null, apply: null, judging: null, conditions: [], documents: [] };
    var dropped = [];

    if (p.deadline) {
      if (!quoteInText(p.deadline_quote, text)) dropped.push({ field: "deadline", value: p.deadline, reason: "quote_not_found" });
      else {
        var d = verifyDeadline(p);
        if (!d.ok) dropped.push({ field: "deadline", value: p.deadline, reason: d.reason });
        else kept.deadline = { value: p.deadline, quote: p.deadline_quote };
      }
    }

    if (p.amount) {
      if (!quoteInText(p.amount_quote, text)) dropped.push({ field: "amount", value: p.amount, reason: "quote_not_found" });
      else kept.amount = { value: p.amount, quote: p.amount_quote };
    }

    [["apply", p.apply_method, p.apply_quote], ["judging", p.judging, p.judging_quote]].forEach(function (row) {
      var key = row[0], value = row[1], quote = row[2];
      if (!value) return;
      if (!quoteInText(quote, text)) dropped.push({ field: key, value: value, reason: "quote_not_found" });
      else kept[key] = { value: value, quote: quote };
    });

    p.eligibility.forEach(function (e) {
      if (!e.condition) return;
      if (!quoteInText(e.quote, text)) dropped.push({ field: "eligibility", value: e.condition, reason: "quote_not_found" });
      else kept.conditions.push({ condition: e.condition, quote: e.quote });
    });

    p.documents.forEach(function (d) {
      if (!d.name) return;
      if (!quoteInText(d.quote || d.name, text)) dropped.push({ field: "documents", value: d.name, reason: "quote_not_found" });
      else kept.documents.push({ name: d.name, quote: d.quote || d.name });
    });

    return { kept: kept, dropped: dropped };
  }

  /* ---------- merging a verified draft with the rule engine ---------- */

  function sameMoney(a, b) {
    var clean = function (s) {
      return norm(s).replace(/[\s,]/g, "").replace(/원$/, "");
    };
    return clean(a) === clean(b);
  }

  function docKey(s) {
    return norm(s)
      .replace(/[\s()\[\]{}·・,.\-]/g, "")
      .replace(/수집|이용|및/g, "");
  }

  /* same: the rule engine already lists that document.
     refine: the AI's name is a longer variant of one the rules list
             (사실증명 → 사실증명(사업자등록사실여부)).
     new: the rule engine's dictionary never saw it. */
  function relateDoc(docs, name) {
    var n = docKey(name);
    if (!n) return "new";
    var list = docs || [];
    for (var i = 0; i < list.length; i++) { if (docKey(list[i]) === n) return "same"; }
    for (var j = 0; j < list.length; j++) {
      var dd = docKey(list[j]);
      if (dd && (n.indexOf(dd) >= 0 || dd.indexOf(n) >= 0)) return "refine";
    }
    return "new";
  }

  /* parsed: Engine.parse(text); proposal: raw JSON or text; text: the notice.
     Returns what the app should show next to the rules' result. */
  function merge(parsed, proposal, text) {
    var v = verify(proposal, text);
    var k = v.kept;
    var out = {
      crosscheck: [],   // rule value vs AI value, same field
      filled: [],       // rules found nothing, AI's verified value fills it
      notes: [],        // AI read something the rules also read, kept as reference
      addedDocs: [],
      conditions: k.conditions,
      dropped: v.dropped,
      counts: { kept: 0, dropped: v.dropped.length },
      applyDeadline: null
    };

    if (k.deadline) {
      out.counts.kept++;
      if (!parsed.deadline) {
        out.filled.push({ field: "deadline", value: k.deadline.value, quote: k.deadline.quote });
        out.applyDeadline = k.deadline.value;
      } else if (parsed.deadline === k.deadline.value) {
        out.crosscheck.push({ field: "deadline", same: true, rule: parsed.deadline, ai: k.deadline.value, quote: k.deadline.quote });
      } else {
        out.crosscheck.push({ field: "deadline", same: false, rule: parsed.deadline, ai: k.deadline.value, quote: k.deadline.quote });
      }
    }

    if (k.amount) {
      out.counts.kept++;
      var ruleAmount = (parsed.amounts || [])[0] || "";
      if (!ruleAmount) out.filled.push({ field: "amount", value: k.amount.value, quote: k.amount.quote });
      else if (sameMoney(ruleAmount, k.amount.value)) {
        out.crosscheck.push({ field: "amount", same: true, rule: ruleAmount, ai: k.amount.value, quote: k.amount.quote });
      } else {
        out.notes.push({ field: "amount", value: k.amount.value, quote: k.amount.quote });
      }
    }

    [["apply", "how"], ["judging", "eval"]].forEach(function (row) {
      var key = row[0], ruleKey = row[1];
      var item = k[key];
      if (!item) return;
      out.counts.kept++;
      var ruleText = parsed[ruleKey + "Line"] || "";
      if (!ruleText) out.filled.push({ field: key, value: item.value, quote: item.quote });
      else out.notes.push({ field: key, value: item.value, quote: item.quote });
    });

    k.documents.forEach(function (d) {
      out.counts.kept++;
      var rel = relateDoc(parsed.docs, d.name);
      if (rel === "new") out.addedDocs.push(d);
      else out.notes.push({ field: "documents", value: d.name, quote: d.quote, kind: rel });
    });

    out.counts.kept += k.conditions.length;
    return out;
  }

  /* ---------- the one call that leaves the browser ---------- */

  function endpointFor(provider, base) {
    var p = PROVIDERS[provider] || PROVIDERS.adaption;
    var root = String(base || p.base || "").replace(/\/+$/, "");
    if (!root) throw new Error("no_endpoint");
    return root + p.path;
  }

  function bodyFor(provider, model, text) {
    var api = (PROVIDERS[provider] || {}).api;
    if (api === "responses") {
      return {
        model: model,
        instructions: SPEC,
        input: String(text).trim(),
        temperature: 0,
        max_output_tokens: 1500,
        store: false
      };
    }
    return {
      model: model,
      temperature: 0,
      max_tokens: 1500,
      messages: [{ role: "system", content: SPEC }, { role: "user", content: String(text).trim() }]
    };
  }

  /* opts: {provider, base, model, key, text, signal}
     Resolves {proposal, raw, payload, ms}. The key stays in this function. */
  function call(opts) {
    var started = Date.now();
    var p = PROVIDERS[opts.provider] || PROVIDERS.adaption;
    var url = endpointFor(opts.provider, opts.base);
    var model = String(opts.model || p.model || "").trim();
    if (!model) return Promise.reject(new Error("no_model"));
    return fetch(url, {
      method: "POST",
      mode: "cors",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + String(opts.key || "").trim()
      },
      body: JSON.stringify(bodyFor(opts.provider, model, opts.text)),
      signal: opts.signal
    }).then(function (r) {
      return r.text().then(function (t) {
        if (!r.ok) {
          var err = new Error("http_" + r.status);
          err.status = r.status;
          err.detail = t.slice(0, 300);
          throw err;
        }
        var payload;
        try { payload = JSON.parse(t); } catch (e) { throw new Error("bad_json_response"); }
        var raw = extractText(payload);
        return { proposal: parseProposal(raw), raw: raw, payload: payload, ms: Date.now() - started, model: model };
      });
    });
  }

  return {
    PROVIDERS: PROVIDERS, SPEC: SPEC,
    buildPrompt: buildPrompt, extractText: extractText, parseProposal: parseProposal,
    verify: verify, merge: merge, call: call, endpointFor: endpointFor, bodyFor: bodyFor,
    quoteInText: quoteInText, deadlineSupported: deadlineSupported, norm: norm
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = AI;
if (typeof window !== "undefined") window.NL_AI = AI;
