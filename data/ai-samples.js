/* Recorded AI drafts, so the AI path can be shown without a key.

   The first entry is the verbatim JSON an Adaption hosted model returned on
   2026-12-04 for the 농촌창업 sample, run in Adaption's own chat (the chat UI
   does not print the model id; the API default is `qwen3.5-397b`).
   Nothing in it was edited: the deadline comes back with a quote that is a
   slice of the published line, and the amount comes back normalised to digits.

   The second entry is not a model output. It is a hand-built draft with three
   wrong claims mixed in, kept as a fixture so the demo (and the tests) can show
   what the quote check throws away. */
window.AI_SAMPLES = {
  "rural-2027": {
    label: "Adaption · 2026-12-04 기록",
    source: "adaptionlabs.ai /app/chat",
    recorded: "2026-12-04",
    raw: "{\"deadline\":\"2026-12-10\",\"deadline_quote\":\"2026. 12. 10.(목) 18:00\",\"amount\":\"135,000,000\",\"amount_quote\":\"총 1억 3,500만원\",\"apply_method\":\"2027 농촌창업 경진대회 누리집 온라인 접수만 가능하며, 서류는 PDF로 변환해 제출합니다\",\"apply_quote\":\"2027 농촌창업 경진대회 누리집 온라인 접수만 가능하며, 서류는 PDF로 변환해 제출합니다\",\"judging\":\"서면심사(12월, 약 40팀) → 현장심사(2027년 1월, 약 20팀) → 발표심사(2027년 2월, 약 15팀)\",\"judging_quote\":\"서면심사(12월, 약 40팀) → 현장심사(2027년 1월, 약 20팀) → 발표심사(2027년 2월, 약 15팀)\",\"eligibility\":[{\"condition\":\"농촌 기반 사업 운영\",\"quote\":\"농촌에 기반을 두고 농촌 지역의 유무형 자원을 활용하여 사업을 운영하는 창업자 또는 예비 창업자\"},{\"condition\":\"업력 7년 이내\",\"quote\":\"업력 7년 이내의 창업자(2019. 11. 13. 이후 창업자)로 한정합니다\"}],\"documents\":[{\"name\":\"참가신청서\",\"quote\":\"참가신청서\"},{\"name\":\"사업계획서\",\"quote\":\"사업계획서\"},{\"name\":\"개인정보 수집 및 이용동의서\",\"quote\":\"개인정보 수집 및 이용동의서\"},{\"name\":\"참가서약서\",\"quote\":\"참가서약서\"},{\"name\":\"사업자등록증(개인사업자)\",\"quote\":\"개인사업자는 사업자등록증과 사실증명\"},{\"name\":\"사실증명(개인사업자)\",\"quote\":\"개인사업자는 사업자등록증과 사실증명\"},{\"name\":\"사실증명-사업자등록사실여부(예비창업자)\",\"quote\":\"예비창업자는 사실증명(사업자등록사실여부)을 제출합니다\"}]}"
  },
  "smartcity-ai": {
    label: "Adaption · 2026-12-04 기록",
    source: "adaptionlabs.ai /app/chat",
    recorded: "2026-12-04",
    raw: "{\"deadline\":\"2026-12-14\",\"deadline_quote\":\"접수기간: 2026. 11. 16.(월) ~ 2026. 12. 14.(월) 18:00\",\"amount\":\"1,000만원\",\"amount_quote\":\"총 1,000만원. Track 01 대상 1점 100만원, Track 02 대상 1점 300만원 등.\",\"apply_method\":\"공모전 누리집 온라인 접수\",\"apply_quote\":\"공모전 누리집 온라인 접수만 가능하며 방문·우편·이메일 접수는 받지 않습니다.\",\"judging\":\"창의성·독창성 30점, 시민 체감도·필요성 30점, 실현 가능성 20점, 국가시범도시 적용성 20점\",\"judging_quote\":\"심사기준: 창의성·독창성 30점, 시민 체감도·필요성 30점, 실현 가능성 20점, 국가시범도시 적용성 20점.\",\"eligibility\":[{\"condition\":\"Track 01 아이디어 부문 참여 자격\",\"quote\":\"Track 01 아이디어 부문은 국민 누구나 개인 자격으로 참여할 수 있습니다.\"},{\"condition\":\"Track 01 미성년자 제한\",\"quote\":\"만 14세 미만은 법정대리인 동의서를 첨부해야 합니다.\"},{\"condition\":\"Track 02 기술·서비스 부문 참여 자격\",\"quote\":\"Track 02 기술·서비스 부문은 AI 기술이나 서비스를 개발·보유한 기업, 대학, 연구기관, 스타트업이 참여할 수 있으며\"}],\"documents\":[{\"name\":\"법정대리인 동의서\",\"quote\":\"만 14세 미만은 법정대리인 동의서를 첨부해야 합니다.\"},{\"name\":\"사업자등록증 또는 고유번호증 사본\",\"quote\":\"사업자등록증 또는 고유번호증 사본을 제출해야 합니다.\"},{\"name\":\"아이디어 제안서\",\"quote\":\"Track 01은 아이디어 제안서 6개 항목을 홈페이지에서 직접 입력합니다.\"}]}"
  },
  "rural-2027-gate": {
    label: "검증 게이트 시연 · 틀린 제안 3건 포함 (모델 출력 아님)",
    source: "test fixture",
    recorded: "2026-12-04",
    raw: "{\"deadline\":\"2026-11-16\",\"deadline_quote\":\"접수 마감: 2026. 11. 16. 18:00\",\"amount\":\"1억 3,500만원\",\"amount_quote\":\"총 1억 3,500만원\",\"apply_method\":null,\"apply_quote\":null,\"judging\":null,\"judging_quote\":null,\"eligibility\":[{\"condition\":\"만 39세 이하 청년\",\"quote\":\"만 39세 이하 청년 대표자만 신청할 수 있습니다\"}],\"documents\":[{\"name\":\"참가신청서\",\"quote\":\"참가신청서\"},{\"name\":\"추천서\",\"quote\":\"소속 기관장 추천서 1부\"}]}"
  }
};
