"use strict";
/* Béo Chấm Bài — English Essay Grader
   Phương pháp dựa trên nexaforgelab/english-skill:
   - ielts-writing-agent: chấm 4 tiêu chí Task Response / Coherence & Cohesion /
     Lexical Resource / Grammatical Range & Accuracy, kèm gợi ý cải thiện.
   - writing-coach: chẩn đoán -> điểm mạnh -> chỗ cần sửa -> kế hoạch nâng band.
   - proofreading-agent: quét lỗi, phân loại, giải thích, cho cách sửa.
   Chấm tại chỗ bằng phân tích văn bản (không cần mạng, không cần key).
   Chế độ AI (tùy chọn) gọi API tương thích OpenAI bằng key của chính người dùng. */

const $ = (id) => document.getElementById(id);
const els = {
  taskType: $("taskType"), targetBand: $("targetBand"), prompt: $("promptInput"),
  essay: $("essayInput"), fileInput: $("fileInput"), dropZone: $("dropZone"),
  fileStatus: $("fileStatus"), wordCount: $("wordCount"), paraCount: $("paraCount"),
  minHint: $("minWordsHint"), gradeBtn: $("gradeBtn"), gradeStatus: $("gradeStatus"),
  result: $("result"), empty: $("emptyResult"), actions: $("resultActions"),
  apiKey: $("apiKey"), apiBase: $("apiBase"), apiModel: $("apiModel"), saveKey: $("saveKey"),
};

const MIN_WORDS = { task2: 250, task1: 150, essay: 150, email: 80 };
const TASK_LABEL = {
  task2: "IELTS Writing Task 2", task1: "IELTS Writing Task 1",
  essay: "General essay", email: "Email / letter",
};

/* ---------- tiện ích ---------- */
const wordsOf = (t) => (t.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || []);
const sentencesOf = (t) => t.split(/[.!?]+/).map(s => s.trim()).filter(s => wordsOf(s).length >= 2);
const paragraphsOf = (t) => t.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const toBand = (v) => clamp(Math.round(v * 2) / 2, 3.5, 9);
const esc = (s) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- dữ liệu phân tích ---------- */
const LINKERS = ["however","moreover","furthermore","in addition","on the other hand","in contrast",
  "consequently","therefore","as a result","for example","for instance","in conclusion","to conclude",
  "firstly","secondly","finally","in my opinion","i believe","admittedly","nevertheless","meanwhile",
  "similarly","in particular","overall","in summary","although","whereas","despite","in spite of",
  "because","since","so that","in order to","such as","in fact","indeed","on the contrary"];
const ACADEMIC = new Set(("significant significantly considerable substantial furthermore moreover however nevertheless " +
  "consequently therefore whereas although despite considerable contribute contribution impact factor factors aspect aspects " +
  "issue issues society social economic economy environment environmental government policy policies individual individuals " +
  "benefit benefits advantage disadvantages disadvantage particularly especially generally typically tend tends likely unlikely " +
  "essential crucial vital major minor various numerous increasing increase decrease decline growth development education " +
  "technology modern traditional culture cultural values behaviour behavior experience knowledge skills opportunity opportunities " +
  "challenge challenges solution solutions approach approaches perspective perspectives argument arguments evidence research " +
  "studies study data percent percentage proportion average approximately roughly whereas compared comparison contrast " +
  "effective efficiently effectively improve improvement enhance reduce reduction prevent encourage promote support provide " +
  "require requires necessary necessity available access quality standard standards level levels process processes result results").split(" "));
const STOP = new Set("the a an and or but if of to in on for with as by at from is are was were be been being it its this that these those i you he she we they my your his her our their me him us them do does did have has had will would can could should may might not no yes so than then there here what which who whom when where why how all any some more most other into about over after before between".split(" "));

/* Lỗi thường gặp: [regex, tên lỗi, giải thích tiếng Việt, [option A, option B], chỉ số option khuyên dùng] */
const ISSUE_RULES = [
  [/\balot\b/i, "Chính tả", "“alot” không phải một từ — viết tách ra hoặc dùng từ trang trọng hơn.",
    ["a lot", "a considerable amount ★"]],
  [/\bpeoples\b/i, "Danh từ số nhiều", "“people” đã là số nhiều rồi, không thêm s.",
    ["people ★", "individuals"]],
  [/\bchildrens\b/i, "Danh từ số nhiều", "Số nhiều của child là children, không thêm s nữa.",
    ["children ★", "youngsters"]],
  [/\bmore better\b|\bmore easier\b|\bmore faster\b/i, "So sánh hơn", "Tính từ ngắn đã có -er thì không thêm “more” phía trước.",
    ["better ★", "more effective"]],
  [/\bin nowadays\b|\bnowadays,? (?:people|we|the)\b/i, "Cụm mở bài sáo mòn", "“Nowadays” mở bài nghe rất học thuộc lòng, giám khảo trừ điểm Lexical Resource.",
    ["In recent years, ★", "Over the past decade,"]],
  [/\bdiscuss about\b/i, "Giới từ thừa", "“discuss” là ngoại động từ, đi thẳng với tân ngữ, không cần “about”.",
    ["discuss ★", "talk about"]],
  [/\bdespite of\b/i, "Giới từ sai", "“despite” không đi với “of” (chỉ “in spite of” mới có of).",
    ["despite ★", "in spite of"]],
  [/\bi am agree\b|\bi am disagree\b/i, "Động từ", "“agree/disagree” là động từ thường, không dùng với “am”.",
    ["I agree ★", "I am of the opinion that"]],
  [/\bvery very\b/i, "Lặp từ nhấn mạnh", "Lặp “very” nghe trẻ con và yếu; dùng một trạng từ mạnh hơn.",
    ["extremely ★", "remarkably"]],
  [/\ba lot of\b|\blots of\b/i, "Văn phong informal", "“a lot of” dùng trong nói chuyện; bài IELTS nên dùng từ trang trọng hơn.",
    ["a great deal of ★", "numerous"]],
  [/\bkids\b/i, "Văn phong informal", "“kids” là tiếng lóng; trong bài viết dùng “children”.",
    ["children ★", "young people"]],
  [/\bstuff\b|\bthings\b/i, "Từ mơ hồ", "“stuff/things” quá chung chung, không cho thấy vốn từ. Hãy gọi đúng tên sự vật.",
    ["(gọi tên cụ thể) ★", "factors / items (tùy ngữ cảnh)"]],
  [/\bgood\b/i, "Từ yếu, lặp nhiều", "“good” là từ band thấp nếu lặp lại. Thay bằng từ chính xác hơn theo ngữ cảnh.",
    ["beneficial ★", "effective / positive"]],
  [/\bbad\b/i, "Từ yếu, lặp nhiều", "“bad” quá chung. Nói rõ xấu ở điểm nào.",
    ["harmful ★", "detrimental / negative"]],
  [/\bbig\b/i, "Từ yếu", "“big” ít dùng trong văn học thuật; chọn từ theo đúng nghĩa (quy mô, mức độ, tầm quan trọng).",
    ["significant ★", "substantial / major"]],
  [/\bget\b/i, "Văn phong informal", "“get” có nhiều nghĩa mơ hồ; dùng động từ chính xác hơn.",
    ["obtain / receive ★", "become (tùy ngữ cảnh)"]],
  [/\bin my opinion\b/i, "Lặp cụm quan điểm", "Dùng một lần ở mở bài là đủ; lặp lại làm bài nghe đơn điệu.",
    ["From my perspective, ★", "I would argue that"]],
  [/\bfirstly\b/i, "Nối đoạn máy móc", "Firstly/Secondly không sai nhưng rất “mẫu”; band cao nối ý bằng nội dung, không chỉ số thứ tự.",
    ["(nối bằng ý: A further point is that…) ★", "Another key argument is that…"]],
  [/\bpratical\b|\bgoverment\b|\benviroment\b|\bseperate\b|\boccured\b|\buntill\b|\bwich\b|\bteh\b|\badress\b|\bknowlege\b|\bexprience\b|\bsocety\b|\bimportent\b/i,
    "Chính tả", "Lỗi chính tả kéo Lexical Resource xuống rõ rệt ở band 7+.",
    ["(kiểm tra lại chính tả của từ này) ★", "dùng từ đồng nghĩa chắc chắn hơn"]],
  [/\b(\w+) \1\b/i, "Lặp từ liên tiếp", "Hai từ giống nhau đứng cạnh nhau — thường là lỗi gõ thừa.",
    ["(xóa một từ) ★", "thay bằng từ đồng nghĩa"]],
];

/* ---------- phân tích & chấm tại chỗ ---------- */
function analyze(essay, prompt, taskType) {
  const words = wordsOf(essay);
  const sentences = sentencesOf(essay);
  const paras = paragraphsOf(essay);
  const lower = " " + essay.toLowerCase() + " ";
  const unique = new Set(words);
  const contentWords = words.filter(w => !STOP.has(w) && w.length > 2);
  const freq = {};
  contentWords.forEach(w => freq[w] = (freq[w] || 0) + 1);
  const repeated = Object.entries(freq).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const linkersFound = LINKERS.filter(l => lower.includes(" " + l) || lower.includes(l + ","));
  const academicCount = words.filter(w => ACADEMIC.has(w)).length;
  const avgSentLen = sentences.length ? words.length / sentences.length : 0;
  const longSent = sentences.filter(s => wordsOf(s).length >= 22).length;
  const complexMarkers = (essay.toLowerCase().match(/\b(which|who|whom|whose|although|whereas|while|because|since|if|unless|despite|in spite of|so that|in order to|not only|had|were to)\b/g) || []).length;
  const hasConclusion = /\b(in conclusion|to conclude|in summary|overall|to sum up)\b/i.test(essay);
  const hasPosition = /\b(i (?:strongly )?(?:agree|disagree|believe|think|argue)|in my opinion|from my perspective|it is clear that)\b/i.test(essay);
  const hasExample = /\b(for example|for instance|such as|a case in point)\b/i.test(essay);
  const promptWords = prompt ? [...new Set(wordsOf(prompt).filter(w => !STOP.has(w) && w.length > 3))] : [];
  const promptCovered = promptWords.length
    ? promptWords.filter(w => unique.has(w)).length / promptWords.length : null;

  const issues = [];
  for (const [re, type, why, opts] of ISSUE_RULES) {
    const m = essay.match(new RegExp(re.source, "gi"));
    if (m) issues.push({ phrase: m[0], count: m.length, type, why, opts });
  }

  /* --- chấm 4 tiêu chí (ước tính) --- */
  const minW = MIN_WORDS[taskType];
  let tr = 5.5;
  if (words.length >= minW) tr += 1.0; else if (words.length < minW * 0.8) tr -= 0.5; else tr += 0.25;
  if (taskType === "task2" || taskType === "essay") { if (hasPosition) tr += 0.5; else tr -= 0.5; }
  if (hasExample) tr += 0.5;
  if (paras.length >= 4) tr += 0.5; else if (paras.length <= 2) tr -= 0.5;
  if (promptCovered !== null) { if (promptCovered >= 0.5) tr += 0.5; else if (promptCovered < 0.25) tr -= 0.5; }

  let cc = 5.0 + Math.min(1.2, linkersFound.length * 0.15);
  if (paras.length >= 4) cc += 0.5; else if (paras.length === 3) cc += 0.25; else cc -= 0.5;
  if (hasConclusion) cc += 0.5;
  if (repeated.length >= 3) cc -= 0.5;

  const ttr = words.length ? unique.size / words.length : 0;
  let lr = 5.0 + clamp((ttr - 0.35) * 4, 0, 1.5) + clamp(academicCount / Math.max(words.length, 1) * 18, 0, 1.2);
  lr -= Math.min(1.0, issues.filter(i => /informal|mơ hồ|yếu|sáo/.test(i.type)).length * 0.25);
  lr -= Math.min(0.5, repeated.length * 0.15);

  let gra = 5.5;
  if (avgSentLen >= 15 && avgSentLen <= 24) gra += 0.7; else if (avgSentLen > 28 || (avgSentLen > 0 && avgSentLen < 10)) gra -= 0.5;
  gra += clamp(complexMarkers / Math.max(sentences.length, 1) * 1.2, 0, 1.0);
  gra += clamp(longSent / Math.max(sentences.length, 1), 0, 0.5);
  gra -= Math.min(1.2, issues.filter(i => /Chính tả|Động từ|Giới từ|So sánh|Danh từ|Lặp từ/.test(i.type)).length * 0.3);

  if (words.length < minW * 0.8) tr = Math.min(tr, 5.5); // thiếu từ nhiều: trần Task Response
  const scores = {
    tr: toBand(tr), cc: toBand(cc), lr: toBand(lr), gra: toBand(gra),
  };
  scores.overall = toBand((scores.tr + scores.cc + scores.lr + scores.gra) / 4);

  return { words: words.length, sentences: sentences.length, paras: paras.length,
    avgSentLen, ttr, academicCount, linkersFound, repeated, issues, scores,
    hasConclusion, hasPosition, hasExample, promptCovered, minW };
}

function criterionNotes(a, taskType) {
  const s = a.scores;
  const trNote = [
    a.words >= a.minW ? `Đủ độ dài (${a.words}/${a.minW} từ tối thiểu).` : `Bài mới ${a.words} từ, dưới mức tối thiểu ${a.minW} từ — bị trừ nặng tiêu chí này.`,
    (taskType === "task2" || taskType === "essay")
      ? (a.hasPosition ? "Có nêu quan điểm rõ ràng." : "Chưa thấy câu nêu quan điểm rõ (I agree / I believe…) — band 7+ bắt buộc có.")
      : "",
    a.hasExample ? "Có ví dụ minh họa." : "Chưa có ví dụ cụ thể (for example / for instance) — ý đang bị “nói suông”.",
    a.promptCovered !== null
      ? (a.promptCovered >= 0.5 ? "Bám sát từ khóa của đề." : "Ít nhắc lại từ khóa của đề, coi chừng lạc đề hoặc paraphrase chưa tới.")
      : "Chưa nhập đề bài nên Béo chưa kiểm tra được độ bám đề.",
  ].filter(Boolean).join(" ");
  const ccNote = `${a.paras} đoạn, dùng ${a.linkersFound.length} từ nối khác nhau` +
    (a.linkersFound.length ? ` (${a.linkersFound.slice(0, 6).join(", ")}${a.linkersFound.length > 6 ? "…" : ""})` : "") + ". " +
    (a.paras >= 4 ? "Cấu trúc đoạn ổn. " : "Nên chia 4–5 đoạn: mở bài, 2–3 đoạn thân, kết bài. ") +
    (a.hasConclusion ? "Có đoạn kết rõ ràng." : "Chưa có dấu hiệu đoạn kết (In conclusion / Overall…).");
  const lrNote = `Độ đa dạng từ vựng ${(a.ttr * 100).toFixed(0)}%, ${a.academicCount} từ học thuật. ` +
    (a.repeated.length ? `Từ lặp nhiều: ${a.repeated.map(([w, n]) => `${w} (${n} lần)`).join(", ")} — thay bằng từ đồng nghĩa/cụm paraphrase. ` : "Ít lặp từ, tốt. ") +
    (s.lr < 7 ? "Muốn lên 7.0+ cần collocation chính xác (vd: pose a threat, play a crucial role), không phải từ hiếm." : "Vốn từ khá; giữ độ chính xác collocation để không tụt band.");
  const graNote = `Câu dài trung bình ${a.avgSentLen.toFixed(1)} từ, ${a.sentences} câu. ` +
    (a.avgSentLen < 13 ? "Câu còn ngắn và đơn; thêm mệnh đề quan hệ (which/who), câu điều kiện, nhượng bộ (although…). "
      : a.avgSentLen > 26 ? "Câu quá dài dễ sai ngữ pháp và khó đọc; tách bớt câu trên 30 từ. "
      : "Độ dài câu cân đối. ") +
    (s.gra < 7 ? "Ưu tiên viết câu phức đúng ngữ pháp hơn là câu thật dài mà sai." : "Duy trì tỉ lệ câu không lỗi; thử thêm cấu trúc đảo ngữ / phân từ để hướng tới 8.0.");
  return { trNote, ccNote, lrNote, graNote };
}

/* ---------- hiển thị kết quả ---------- */
let lastReportMd = "";

function renderLocal(a, taskType, target) {
  const s = a.scores, n = criterionNotes(a, taskType);
  const gap = (target - s.overall).toFixed(1);
  const crit = [
    ["Task Response / Achievement", s.tr, n.trNote],
    ["Coherence & Cohesion", s.cc, n.ccNote],
    ["Lexical Resource", s.lr, n.lrNote],
    ["Grammatical Range & Accuracy", s.gra, n.graNote],
  ];
  const strengths = [];
  if (a.words >= a.minW) strengths.push(`Đạt độ dài yêu cầu (${a.words} từ).`);
  if (a.hasPosition) strengths.push("Quan điểm rõ ràng ngay từ đầu.");
  if (a.hasExample) strengths.push("Có ví dụ đỡ cho lập luận.");
  if (a.linkersFound.length >= 6) strengths.push(`Dùng đa dạng ${a.linkersFound.length} từ nối.`);
  if (a.paras >= 4) strengths.push("Bố cục đoạn văn hợp lý.");
  if (!strengths.length) strengths.push("Đã có bài hoàn chỉnh để sửa — đó là bước khó nhất rồi.");

  const fixes = [];
  if (a.words < a.minW) fixes.push(`Viết đủ ${a.minW} từ trở lên (hiện ${a.words}). Thiếu từ là mất điểm chắc chắn nhất.`);
  if (!a.hasPosition && (taskType === "task2" || taskType === "essay")) fixes.push("Thêm câu quan điểm ở cuối mở bài và nhắc lại ở kết bài.");
  if (!a.hasExample) fixes.push("Mỗi đoạn thân thêm 1 ví dụ cụ thể, rồi giải thích hệ quả của ví dụ đó.");
  if (a.paras < 4) fixes.push("Chia lại thành 4–5 đoạn, mỗi đoạn một ý chính, câu đầu đoạn là topic sentence.");
  if (!a.hasConclusion) fixes.push("Thêm đoạn kết tóm tắt quan điểm, không đưa ý mới vào kết bài.");
  if (a.repeated.length) fixes.push(`Giảm lặp từ: ${a.repeated.map(([w]) => w).join(", ")} — chuẩn bị sẵn 2–3 cách paraphrase cho từ khóa của đề.`);
  fixes.push("Viết lại 1 đoạn yếu nhất theo gợi ý sửa bên dưới, rồi chấm lại để xem band nhích lên không.");

  const issuesHtml = a.issues.length ? a.issues.slice(0, 10).map((i, idx) => `
    <div class="issue">
      <strong>${idx + 1}. <code>${esc(i.phrase)}</code></strong>${i.count > 1 ? ` × ${i.count}` : ""} — ${esc(i.type)}<br>
      <span class="muted">${esc(i.why)}</span>
      <p class="opts">A. ${esc(i.opts[0])}<br>B. ${esc(i.opts[1])}</p>
    </div>`).join("")
    : `<div class="good-box">Không bắt được lỗi mẫu nào trong danh sách kiểm tra của Béo. Vẫn nên đọc lại một lượt tìm lỗi mạo từ (a/the) và chia động từ — hai lỗi máy khó bắt nhất.</div>`;

  els.result.innerHTML = `
    <div class="band-hero">
      <div class="band-big">${s.overall.toFixed(1)}</div>
      <div>
        <p><strong>Band ước tính — ${TASK_LABEL[taskType]}</strong></p>
        <p class="muted">${s.overall >= target
          ? `Đạt mục tiêu ${target.toFixed(1)} rồi đó, giữ phong độ này nhé! 🎉`
          : `Còn cách mục tiêu ${target.toFixed(1)} khoảng ${gap} band. Sửa 3 việc ưu tiên bên dưới trước.`}</p>
      </div>
    </div>
    <div class="criteria">
      ${crit.map(([name, score, note]) => `
        <div class="criterion"><h4>${name}</h4>
          <span class="score">${score.toFixed(1)}</span>
          <div class="bar"><i style="width:${score / 9 * 100}%"></i></div>
          <p>${esc(note)}</p></div>`).join("")}
    </div>
    <div class="stats-grid">
      <div class="stat"><b>${a.words}</b><span>từ</span></div>
      <div class="stat"><b>${a.paras}</b><span>đoạn</span></div>
      <div class="stat"><b>${a.sentences}</b><span>câu</span></div>
      <div class="stat"><b>${a.avgSentLen.toFixed(1)}</b><span>từ / câu</span></div>
      <div class="stat"><b>${a.linkersFound.length}</b><span>từ nối khác nhau</span></div>
      <div class="stat"><b>${a.academicCount}</b><span>từ học thuật</span></div>
    </div>
    <h3 class="section">✅ Điểm đang làm tốt</h3>
    <ul class="tight">${strengths.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3 class="section">🎯 Sửa trước 3 việc này</h3>
    <ul class="tight">${fixes.slice(0, 3).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3 class="section">✏️ Chỗ chưa ổn — chọn cách sửa (★ = Béo khuyên dùng)</h3>
    ${issuesHtml}
    <p class="muted small">Đây là chấm phân tích tại chỗ trên trình duyệt. Muốn AI đọc hiểu nội dung và sửa từng câu,
    mở mục “Chế độ AI” ở cột trái và dán API key của bạn, hoặc gửi bài cho Béo trong chat để chấm sâu hơn.</p>`;

  lastReportMd = [
    `# Kết quả chấm — ${TASK_LABEL[taskType]}`, ``,
    `**Band ước tính: ${s.overall.toFixed(1)}** (mục tiêu ${target.toFixed(1)})`, ``,
    ...crit.map(([name, score, note]) => `- **${name}: ${score.toFixed(1)}** — ${note}`), ``,
    `## Điểm tốt`, ...strengths.map(x => `- ${x}`), ``,
    `## Sửa trước`, ...fixes.slice(0, 3).map(x => `- ${x}`), ``,
    `## Chỗ chưa ổn`,
    ...(a.issues.length ? a.issues.map((i, idx) =>
      `${idx + 1}. \`${i.phrase}\` (${i.type}) — ${i.why}\n   - A. ${i.opts[0]}\n   - B. ${i.opts[1]}`)
      : ["- Không bắt được lỗi mẫu nào."]), ``,
    `> Band là ước tính luyện tập, không phải điểm IELTS chính thức.`,
  ].join("\n");
}

/* ---------- chế độ AI (key của người dùng) ---------- */
async function gradeWithAI(essay, prompt, taskType, target) {
  const key = els.apiKey.value.trim();
  const base = els.apiBase.value.trim().replace(/\/$/, "");
  const model = els.apiModel.value.trim() || "gpt-4o-mini";
  const system = [
    "Bạn là giám khảo IELTS Writing kiêm giáo viên sửa bài cho học viên Việt Nam, theo phương pháp ielts-writing-agent + writing-coach + proofreading-agent.",
    "Chấm đúng 4 tiêu chí: Task Response/Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy.",
    "Mỗi tiêu chí: band (bước 0.5), trích nguyên văn 1-2 cụm từ trong bài làm bằng chứng, nói rõ cái gì đang chặn band tiếp theo.",
    "Sau đó liệt kê tối đa 10 chỗ chưa ổn nhất: trích nguyên văn, giải thích ngắn bằng tiếng Việt, cho 2 cách sửa A và B, đánh dấu ★ cho cách khuyên dùng.",
    "Cuối cùng: 3 việc sửa trước để tiến tới band mục tiêu, và viết lại đoạn yếu nhất ở mức band mục tiêu giữ nguyên quan điểm của học viên.",
    "Band là ước tính luyện tập, ghi rõ điều đó. Trả lời bằng tiếng Việt, thuật ngữ IELTS giữ tiếng Anh. Dùng markdown với tiêu đề ##.",
  ].join(" ");
  const user = `Loại bài: ${TASK_LABEL[taskType]}. Band mục tiêu: ${target}.\n\nĐề bài:\n${prompt || "(không có đề)"}\n\nBài viết:\n${essay}`;
  const res = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
    body: JSON.stringify({ model, temperature: 0.3,
      messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error("API trả lỗi " + res.status + " — kiểm tra lại key / địa chỉ API / model.");
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("API không trả nội dung chấm.");
  return text;
}

function mdToHtml(md) {
  return esc(md)
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h2>$1</h2>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/^- (.*)$/gm, "• $1")
    .replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>");
}

/* ---------- lịch sử ---------- */
function saveHistory(entry) {
  try {
    const h = JSON.parse(localStorage.getItem("beo-grader-history") || "[]");
    h.unshift(entry); localStorage.setItem("beo-grader-history", JSON.stringify(h.slice(0, 20)));
    renderHistory();
  } catch (_) { /* trình duyệt chặn lưu trữ thì bỏ qua */ }
}
function renderHistory() {
  let h = [];
  try { h = JSON.parse(localStorage.getItem("beo-grader-history") || "[]"); } catch (_) {}
  $("historyBox").classList.toggle("hidden", !h.length);
  $("historyList").innerHTML = h.map(e =>
    `<li>${esc(e.when)} — ${esc(e.task)}: <strong>${esc(e.band)}</strong> (${e.words} từ)</li>`).join("");
}

/* ---------- sự kiện chính ---------- */
function refreshCounts() {
  const t = els.essay.value;
  const w = wordsOf(t).length, p = paragraphsOf(t).length;
  els.wordCount.textContent = w + " từ";
  els.paraCount.textContent = p + " đoạn";
  const min = MIN_WORDS[els.taskType.value];
  els.minHint.textContent = w === 0 ? `Tối thiểu ${min} từ`
    : w < min ? `⚠ còn thiếu ${min - w} từ nữa mới đủ tối thiểu` : `✓ đủ độ dài tối thiểu (${min})`;
}
els.essay.addEventListener("input", refreshCounts);
els.taskType.addEventListener("change", () => { refreshCounts(); resetTimer(); });

document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
  $("tab-paste").classList.toggle("hidden", tab.dataset.tab !== "paste");
  $("tab-upload").classList.toggle("hidden", tab.dataset.tab !== "upload");
}));

async function readFile(file) {
  els.fileStatus.textContent = "Đang đọc " + file.name + " …";
  try {
    let text = "";
    if (/\.docx$/i.test(file.name)) {
      if (typeof mammoth === "undefined") throw new Error("Chưa tải được thư viện đọc .docx (cần mạng lần đầu). Hãy thử file .txt hoặc dán bài trực tiếp.");
      const buf = await file.arrayBuffer();
      text = (await mammoth.extractRawText({ arrayBuffer: buf })).value;
    } else {
      text = await file.text();
    }
    if (!text.trim()) throw new Error("File trống hoặc không đọc được chữ trong file.");
    els.essay.value = text.trim();
    refreshCounts();
    els.fileStatus.textContent = `✓ Đã đọc ${file.name} (${wordsOf(text).length} từ). Bấm “Chấm bài cho tôi” nhé.`;
    document.querySelector('[data-tab="paste"]').click();
  } catch (err) {
    els.fileStatus.textContent = "⚠ " + err.message;
  }
}
els.dropZone.addEventListener("click", () => els.fileInput.click());
els.dropZone.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") els.fileInput.click(); });
els.fileInput.addEventListener("change", () => { if (els.fileInput.files[0]) readFile(els.fileInput.files[0]); });
["dragover", "dragenter"].forEach(ev => els.dropZone.addEventListener(ev, e => {
  e.preventDefault(); els.dropZone.classList.add("drag");
}));
["dragleave", "drop"].forEach(ev => els.dropZone.addEventListener(ev, e => {
  e.preventDefault(); els.dropZone.classList.remove("drag");
}));
els.dropZone.addEventListener("drop", e => {
  const f = e.dataTransfer.files[0]; if (f) readFile(f);
});

els.gradeBtn.addEventListener("click", async () => {
  const essay = els.essay.value.trim();
  const taskType = els.taskType.value;
  const target = parseFloat(els.targetBand.value);
  if (wordsOf(essay).length < 30) {
    els.gradeStatus.textContent = "⚠ Bài ngắn quá (dưới 30 từ) — dán bài đầy đủ hoặc tải file lên trước nhé.";
    return;
  }
  els.gradeBtn.disabled = true;
  els.gradeStatus.textContent = "Béo đang chấm…";
  try {
    const a = analyze(essay, els.prompt.value.trim(), taskType);
    renderLocal(a, taskType, target);
    els.empty.classList.add("hidden");
    els.result.classList.remove("hidden");
    els.actions.classList.remove("hidden");
    saveHistory({ when: new Date().toLocaleString("vi-VN"), task: TASK_LABEL[taskType],
      band: a.scores.overall.toFixed(1), words: a.words });
    els.gradeStatus.textContent = "✓ Chấm xong (phân tích tại chỗ).";
    if (els.apiKey.value.trim()) {
      els.gradeStatus.textContent = "✓ Chấm tại chỗ xong. Đang gọi AI chấm sâu thêm…";
      try {
        const aiText = await gradeWithAI(essay, els.prompt.value.trim(), taskType, target);
        els.result.innerHTML += `<h3 class="section">🤖 AI chấm chi tiết</h3><div class="ai-result"><p>${mdToHtml(aiText)}</p></div>`;
        lastReportMd += "\n\n## AI chấm chi tiết\n\n" + aiText;
        els.gradeStatus.textContent = "✓ Chấm xong cả hai lớp: tại chỗ + AI.";
        if (els.saveKey.checked) localStorage.setItem("beo-grader-api-key", els.apiKey.value.trim());
      } catch (err) {
        els.gradeStatus.textContent = "✓ Chấm tại chỗ xong. Lớp AI lỗi: " + err.message;
      }
    }
    $("resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
  } finally {
    els.gradeBtn.disabled = false;
  }
});

$("copyBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(lastReportMd);
  els.gradeStatus.textContent = "✓ Đã copy kết quả.";
});
$("downloadBtn").addEventListener("click", () => {
  const blob = new Blob([lastReportMd], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "ket-qua-cham-bai.md";
  a.click();
  URL.revokeObjectURL(a.href);
});
$("clearBtn").addEventListener("click", () => {
  els.essay.value = ""; els.prompt.value = ""; els.fileStatus.textContent = "";
  refreshCounts();
});
$("sampleBtn").addEventListener("click", () => {
  els.prompt.value = "Some people believe that universities should focus on teaching practical skills rather than theoretical knowledge. To what extent do you agree or disagree?";
  els.essay.value = `In nowadays, many peoples think universities should teach practical skills instead of theory. I am agree with this opinion because students need jobs after graduation.

Firstly, practical skills help students get a good job. For example, a student who learns computer programming can work for a big company and earn alot of money. On the other hand, theoretical knowledge is sometimes not useful in real life. A lot of graduates have good degrees but they cannot do real work, and this is a bad thing for society.

Secondly, employers want workers who can do things immediately. If universities only teach theory, companies must spend time and money to train new staff. However, theory is also important because it helps students understand why things happen and solve new problems in the future.

In conclusion, I believe universities should focus more on practical skills, but they should not forget theoretical knowledge completely. A balance between the two is the best way for students and for society.`;
  refreshCounts();
  els.gradeStatus.textContent = "Đã nạp bài mẫu (cố tình có vài lỗi) — bấm Chấm bài để xem Béo bắt lỗi nhé.";
});

/* ---------- đồng hồ luyện viết ---------- */
let timerLeft = 40 * 60, timerId = null;
function showTimer() {
  const m = String(Math.floor(timerLeft / 60)).padStart(2, "0");
  const s = String(timerLeft % 60).padStart(2, "0");
  $("timerDisplay").textContent = `${m}:${s}`;
}
function resetTimer() {
  clearInterval(timerId); timerId = null;
  timerLeft = (els.taskType.value === "task1" ? 20 : 40) * 60;
  $("timerBtn").textContent = "▶ Bắt đầu";
  showTimer();
}
$("timerBtn").addEventListener("click", () => {
  if (timerId) { clearInterval(timerId); timerId = null; $("timerBtn").textContent = "▶ Tiếp tục"; return; }
  $("timerBtn").textContent = "⏸ Tạm dừng";
  timerId = setInterval(() => {
    timerLeft = Math.max(0, timerLeft - 1); showTimer();
    if (timerLeft === 0) { clearInterval(timerId); timerId = null; $("timerBtn").textContent = "▶ Bắt đầu";
      els.gradeStatus.textContent = "⏰ Hết giờ luyện viết rồi — bấm Chấm bài thôi!"; }
  }, 1000);
});
$("timerReset").addEventListener("click", resetTimer);

/* ---------- khởi tạo ---------- */
try {
  const saved = localStorage.getItem("beo-grader-api-key");
  if (saved) { els.apiKey.value = saved; els.saveKey.checked = true; }
} catch (_) {}
refreshCounts(); resetTimer(); renderHistory();
