"use strict";
/* Béo Chấm Bài - English Essay Grader
   Phương pháp dựa trên nexaforgelab/english-skill:
   - ielts-writing-agent: chấm 4 tiêu chí Task Response / Coherence & Cohesion /
     Lexical Resource / Grammatical Range & Accuracy, kèm gợi ý cải thiện.
   - writing-coach: chẩn đoán -> điểm mạnh -> chỗ cần sửa -> kế hoạch nâng band.
   - proofreading-agent: quét lỗi, phân loại, giải thích, cho cách sửa.
   Trang này KHÔNG tự chấm: bấm gửi là bài đi tới Béo (qua GitHub Issue),
   chính Béo đọc và chấm, kết quả trả về hiện ngay tại trang. */

const $ = (id) => document.getElementById(id);
const els = {
  taskType: $("taskType"), targetBand: $("targetBand"), prompt: $("promptInput"),
  essay: $("essayInput"), fileInput: $("fileInput"), dropZone: $("dropZone"),
  fileStatus: $("fileStatus"), wordCount: $("wordCount"), paraCount: $("paraCount"),
  minHint: $("minWordsHint"), gradeBtn: $("gradeBtn"), gradeStatus: $("gradeStatus"),
  result: $("result"), empty: $("emptyResult"), actions: $("resultActions"),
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

/* ---------- hiển thị kết quả ---------- */
let lastReportMd = "";


function mdToHtml(md) {
  const lines = esc(md).split("\n");
  const out = [];
  let i = 0;
  const inline = (t) => {
    const stash = [];
    const keep = (html) => "\u0001" + (stash.push(html) - 1) + "\u0002";
    const r = t
      .replace(/&quot;([^&]{8,220}?)&quot;/g, (_, q) => keep('<mark class="hl-quote">"' + q + '"</mark>'))
      .replace(/"([^"]{8,220}?)"/g, (_, q) => keep('<mark class="hl-quote">"' + q + '"</mark>'))
      .replace(/\[([^\]]{2,30})\]/g, (_, q) => keep('<span class="tag-chip">' + q + "</span>"))
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
    return r.replace(/\u0001(\d+)\u0002/g, (_, n) => stash[Number(n)]);
  };
  while (i < lines.length) {
    const line = lines[i];
    // bảng markdown
    if (/^\|.*\|$/.test(line.trim()) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      let html = "<table><thead><tr>" + cells(line).map(c => `<th>${inline(c)}</th>`).join("") + "</tr></thead><tbody>";
      i += 2;
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) {
        html += "<tr>" + cells(lines[i]).map(c => `<td>${inline(c)}</td>`).join("") + "</tr>";
        i++;
      }
      out.push(html + "</tbody></table>");
      continue;
    }
    if (/^&gt;\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^&gt;\s?/.test(lines[i])) { buf.push(lines[i].replace(/^&gt;\s?/, "")); i++; }
      out.push(`<blockquote>${inline(buf.join(" "))}</blockquote>`);
      continue;
    }
    if (/^#{1,3}\s/.test(line)) {
      const level = line.match(/^#+/)[0].length;
      out.push(`<h${level === 1 ? 2 : level}>${inline(line.replace(/^#+\s/, ""))}</h${level === 1 ? 2 : level}>`);
      i++; continue;
    }
    if (/^-{3,}$/.test(line.trim())) { out.push("<hr>"); i++; continue; }
    if (/^\s*-\s/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*-\s/.test(lines[i])) { buf.push(lines[i].replace(/^\s*-\s/, "")); i++; }
      out.push("<ul>" + buf.map(b => `<li class="${b.includes("★") ? "opt-star" : ""}">${inline(b)}</li>`).join("") + "</ul>");
      continue;
    }
    if (/^\s*\d+\.\s/.test(line)) {
      let html = '<ol class="review-list">';
      while (i < lines.length && /^\s*\d+\.\s/.test(lines[i])) {
        const num = lines[i].match(/^\s*(\d+)\./)[1];
        html += `<li value="${num}"><div class="review-head">${inline(lines[i].replace(/^\s*\d+\.\s/, ""))}</div>`;
        i++;
        const subs = [];
        while (i < lines.length && (/^\s*-\s/.test(lines[i]) || lines[i].trim() === "")) {
          if (/^\s*-\s/.test(lines[i])) subs.push(lines[i].replace(/^\s*-\s/, ""));
          i++;
          if (i < lines.length && /^\s*\d+\.\s/.test(lines[i])) break;
          if (subs.length && i < lines.length && lines[i].trim() !== "" && !/^\s*-\s/.test(lines[i])) break;
        }
        if (subs.length) html += "<ul>" + subs.map(b =>
          `<li class="${b.includes("★") ? "opt-star" : "opt-alt"}">${inline(b)}</li>`).join("") + "</ul>";
        html += "</li>";
      }
      out.push(html + "</ol>");
      continue;
    }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
    i++;
  }
  return out.join("\n");
}


/* ---------- report báo cáo có biểu đồ ---------- */

function parseScores(md) {
  const overallM = md.match(/Band ước tính:\s*([\d.]+)/i);
  const targetM = md.match(/mục tiêu\s*([\d.]+)/i);
  const codeM = md.match(/BEO-[A-Z0-9]{6}/);
  const criteria = [];
  for (const line of md.split("\n")) {
    const m = line.match(/^\|\s*\*\*(.+?)\*\*\s*\|\s*\*\*([\d.]+)\*\*\s*\|\s*(.+?)\s*\|$/);
    if (!m) continue;
    const subs = m[3].split("·").map(part => {
      const sm = part.trim().match(/^(.*?)\s+([\d.]+)$/);
      return sm ? { label: sm[1], score: parseFloat(sm[2]) } : null;
    }).filter(Boolean);
    criteria.push({ name: m[1], score: parseFloat(m[2]), subs });
  }
  return {
    overall: overallM ? parseFloat(overallM[1]) : null,
    target: targetM ? parseFloat(targetM[1]) : null,
    code: codeM ? codeM[0] : "",
    criteria: criteria.slice(0, 4),
  };
}

function radarSvg(criteria, target) {
  if (criteria.length < 4) return "";
  const cx = 110, cy = 100, R = 72;
  const pt = (i, v) => {
    const a = -Math.PI / 2 + i * Math.PI / 2;
    const r = R * Math.min(v, 9) / 9;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  };
  const ring = (v) => [0, 1, 2, 3].map(i => pt(i, v)).join(" ");
  const labels = ["TR", "CC", "LR", "GRA"];
  const labelPos = [[cx, cy - R - 10], [cx + R + 16, cy + 4], [cx, cy + R + 18], [cx - R - 16, cy + 4]];
  return `<svg viewBox="0 0 220 205" class="radar" role="img" aria-label="Biểu đồ radar 4 tiêu chí">
    ${[3, 6, 9].map(v => `<polygon points="${ring(v)}" fill="none" stroke="#f3d3df" stroke-width="1"/>`).join("")}
    ${target ? `<polygon points="${ring(target)}" fill="none" stroke="#b9a7d9" stroke-width="1.6" stroke-dasharray="5 4"/>` : ""}
    <polygon points="${criteria.map((c, i) => pt(i, c.score)).join(" ")}" fill="rgba(229,107,140,.28)" stroke="#e56b8c" stroke-width="2.2"/>
    ${criteria.map((c, i) => { const [x, y] = pt(i, c.score).split(","); return `<circle cx="${x}" cy="${y}" r="4" fill="#e56b8c" stroke="#fff" stroke-width="1.6"/>`; }).join("")}
    ${labels.map((l, i) => `<text x="${labelPos[i][0]}" y="${labelPos[i][1]}" text-anchor="middle" font-size="12" font-weight="700" fill="#8a4a63">${l}</text>`).join("")}
  </svg>`;
}

function renderReport(md) {
  const { overall, target, code, criteria } = parseScores(md);
  if (overall === null || criteria.length < 4) return `<div class="ai-result">${mdToHtml(md)}</div>`;
  const pct = Math.min(overall, 9) / 9;
  const circ = 2 * Math.PI * 52;
  const gap = target ? Math.max(0, target - overall) : null;
  const weakest = criteria.reduce((a, b) => (b.score < a.score ? b : a));
  const strongest = criteria.reduce((a, b) => (b.score > a.score ? b : a));
  const bodyStart = md.indexOf("## Vì sao");
  const bodyMd = bodyStart > 0 ? md.slice(bodyStart) : md;
  const scaleMarks = [0, 3, 5, 6, 7, 8, 9].map(v =>
    `<span class="scale-mark" style="left:${v / 9 * 100}%">${v}</span>`).join("");
  return `
  <article class="report">
    <header class="report-head">
      <div class="report-avatar" role="img" aria-label="Béo"></div>
      <div>
        <p class="report-kicker">BÁO CÁO CHẤM BÀI · BÉO CHẤM BÀI</p>
        <h2 class="report-title">Kết quả IELTS Writing ${code ? "· " + esc(code) : ""}</h2>
        <p class="muted small">Chấm bởi Béo theo band descriptors IELTS 2023 · ${new Date().toLocaleDateString("vi-VN")} · ước tính luyện tập ±0.5</p>
      </div>
    </header>

    <section class="report-hero">
      <div class="score-ring">
        <svg viewBox="0 0 130 130">
          <circle cx="65" cy="65" r="52" fill="none" stroke="#fdeef4" stroke-width="13"/>
          <circle cx="65" cy="65" r="52" fill="none" stroke="url(#ringGrad)" stroke-width="13"
            stroke-linecap="round" stroke-dasharray="${(circ * pct).toFixed(1)} ${circ.toFixed(1)}"
            transform="rotate(-90 65 65)"/>
          <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#f4a7c0"/><stop offset="1" stop-color="#c96ba0"/>
          </linearGradient></defs>
        </svg>
        <div class="score-center"><strong>${overall.toFixed(1)}</strong><span>Overall</span></div>
      </div>
      <div class="report-summary">
        ${target ? `<p>🎯 Mục tiêu <strong>${target.toFixed(1)}</strong> · còn cách <strong>${gap.toFixed(1)} band</strong></p>` : ""}
        <p>🌟 Mạnh nhất: <strong>${esc(strongest.name)} (${strongest.score})</strong></p>
        <p>🌱 Cần chăm trước: <strong>${esc(weakest.name)} (${weakest.score})</strong></p>
        <div class="band-scale">
          <div class="band-scale-fill" style="width:${pct * 100}%"></div>
          ${target ? `<div class="band-scale-target" style="left:${target / 9 * 100}%" title="Mục tiêu ${target}"></div>` : ""}
          ${scaleMarks}
        </div>
        <p class="muted small">Thang band 0–9 · vạch tím là mục tiêu của Yến</p>
      </div>
      <div class="report-radar">${radarSvg(criteria, target)}
        <p class="muted small" style="text-align:center">Radar 4 tiêu chí · nét đứt tím = mục tiêu</p>
      </div>
    </section>

    <section class="criteria-grid">
      ${criteria.map(c => `
      <div class="criterion-card">
        <div class="criterion-top"><h3>${esc(c.name)}</h3><span class="criterion-score">${c.score}</span></div>
        <div class="bar"><i style="width:${c.score / 9 * 100}%"></i>
          ${target ? `<b class="bar-target" style="left:${target / 9 * 100}%"></b>` : ""}</div>
        ${c.subs.map(s => `
          <div class="sub-row"><span>${esc(s.label)}</span>
            <div class="sub-bar"><i style="width:${s.score / 9 * 100}%"></i></div>
            <strong>${s.score}</strong></div>`).join("")}
      </div>`).join("")}
    </section>

    <section class="report-body">${mdToHtml(bodyMd)}</section>
    <footer class="report-foot">🐾 Béo chấm tận tay cho Hải Yến - band là ước tính luyện tập, không phải điểm IELTS chính thức.</footer>
  </article>`;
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
    `<li>${esc(e.when)} - ${esc(e.task)}: <strong>${esc(e.band)}</strong> (${e.words} từ)</li>`).join("");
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



/* ---------- 2 tab chính: Gửi bài / Kết quả ---------- */
function showMainTab(name) {
  document.querySelectorAll(".main-tab").forEach(t =>
    t.classList.toggle("active", t.dataset.mainTab === name));
  $("panel-send").classList.toggle("hidden", name !== "send");
  $("resultCard").classList.toggle("hidden", name !== "result");
  if (name === "result") $("resultBadge").classList.add("hidden");
}
document.querySelectorAll(".main-tab").forEach(tab =>
  tab.addEventListener("click", () => showMainTab(tab.dataset.mainTab)));

/* ---------- gửi cho Béo chấm qua GitHub Issue ---------- */
const REPO = "yenduong0307/english-essay-grader";
const SUBMIT_ENDPOINT = "https://beo-cham-bai-submit.yenduong0307.workers.dev"; // địa chỉ Cloudflare Worker gửi bài 1 nút bấm (Béo gắn khi cài xong)
let pollTimer = null;

function makeCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let c = "";
  for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return "BEO-" + c;
}

function showWaiting(code, switchTab = true) {
  if (switchTab) showMainTab("result");
  els.empty.classList.add("hidden");
  els.result.classList.remove("hidden");
  els.actions.classList.add("hidden");
  els.result.innerHTML = `
    <div class="empty">
      <p class="empty-icon">🐱</p>
      <h2>Đang chờ Béo chấm…</h2>
      <p class="muted">Mã bài của bạn: <strong>${esc(code)}</strong><br>
      Bài đã bay thẳng tới Béo rồi, không cần bấm thêm gì nữa đâu.
      Chấm xong kết quả sẽ tự hiện ở đây, bạn cứ để trang này mở.
      Xem các bài đã gửi tại <a href="https://github.com/${REPO}/issues" target="_blank" rel="noopener">GitHub Issues</a>.</p>
      <p class="muted" id="pollNote">Đang kiểm tra…</p>
    </div>`;
}

function showGraded(body, number, url) {
  clearInterval(pollTimer); pollTimer = null;
  try { localStorage.removeItem("beo-grader-pending"); } catch (_) {}
  lastReportMd = body;
  els.result.innerHTML = renderReport(body) + `
    <p class="muted small">Kết quả cũng nằm tại <a href="${esc(url)}" target="_blank" rel="noopener">bài số ${number} trên GitHub</a>.</p>`;
  els.actions.classList.remove("hidden");
  els.gradeStatus.textContent = "✓ Béo chấm xong rồi đó!";
  if ($("resultCard").classList.contains("hidden")) $("resultBadge").classList.remove("hidden");
  saveHistory({ when: new Date().toLocaleString("vi-VN"), task: TASK_LABEL[els.taskType.value],
    band: "Béo chấm", words: wordsOf(els.essay.value).length });
  return true;
}

async function pollForResult(code) {
  const note = () => document.getElementById("pollNote");
  try {
    if (SUBMIT_ENDPOINT) {
      const wr = await fetch(`${SUBMIT_ENDPOINT}/result?code=${encodeURIComponent(code)}`);
      if (wr.ok) {
        const w = await wr.json();
        if (!w.found) { if (note()) note().textContent = "Béo đang nhận bài, trang sẽ tự kiểm tra lại sau 15 giây."; return false; }
        if (!w.graded) { if (note()) note().textContent = `Béo đã nhận bài rồi (bài số ${w.number}). Đang chấm, chờ chút nhé…`; return false; }
        return showGraded(w.graded, w.number, w.url);
      }
    }
    const r = await fetch(`https://api.github.com/repos/${REPO}/issues?state=all&per_page=30&sort=created&direction=desc`);
    if (!r.ok) throw new Error("api " + r.status);
    const issues = await r.json();
    const issue = issues.find(i => !i.pull_request && (i.title || "").includes(code));
    if (!issue) {
      if (note()) note().textContent = "Béo đang nhận bài, trang sẽ tự kiểm tra lại sau 15 giây.";
      return false;
    }
    if (note()) note().innerHTML = `Béo đã nhận bài rồi (issue #${issue.number}). Đang chấm, chờ chút nhé…`;
    const cr = await fetch(issue.comments_url);
    if (!cr.ok) return false;
    const comments = await cr.json();
    const graded = [...comments].reverse().find(c => (c.body || "").includes("BÉO ĐÃ CHẤM"));
    if (!graded) return false;
    return showGraded(graded.body, issue.number, issue.html_url);
  } catch (_) {
    if (note()) note().textContent = "Chưa kiểm tra được (mạng/GitHub bận), trang sẽ thử lại sau 15 giây.";
    return false;
  }
}

function startPolling(code, switchTab = true) {
  showWaiting(code, switchTab);
  clearInterval(pollTimer);
  pollForResult(code);
  pollTimer = setInterval(() => pollForResult(code), 15000);
}

els.gradeBtn.addEventListener("click", async () => {
  const essay = els.essay.value.trim();
  const taskType = els.taskType.value;
  const target = parseFloat(els.targetBand.value);
  if (wordsOf(essay).length < 30) {
    els.gradeStatus.textContent = "⚠ Bài ngắn quá (dưới 30 từ) - dán bài đầy đủ hoặc tải file lên trước nhé.";
    return;
  }
  const code = makeCode();
  const title = `[Chấm bài ${code}] ${TASK_LABEL[taskType]} - band mục tiêu ${target.toFixed(1)}`;
  const body = [
    `**Mã bài:** ${code}`,
    `**Loại bài:** ${TASK_LABEL[taskType]}`,
    `**Band mục tiêu:** ${target.toFixed(1)}`,
    `**Số từ:** ${wordsOf(essay).length}`,
    ``,
    `## Đề bài`,
    els.prompt.value.trim() || "(không có đề)",
    ``,
    `## Bài viết`,
    essay,
    ``,
    `---`,
    `Béo ơi, chấm bài này cho Hải Yến nhé: band ước tính 4 tiêu chí, chỗ chưa ổn kèm options A/B (★ cách khuyên dùng), 3 việc sửa trước.`,
  ].join("\n");
  try { localStorage.setItem("beo-grader-pending", code); } catch (_) {}

  // Gửi 1 nút bấm qua Cloudflare Worker (không cần qua GitHub bấm Submit)
  if (SUBMIT_ENDPOINT) {
    let passcode = "";
    try { passcode = localStorage.getItem("beo-grader-passcode") || ""; } catch (_) {}
    if (!passcode) {
      passcode = prompt("Nhập mật khẩu gửi bài của Yến (chỉ hỏi lần đầu, máy sẽ nhớ):") || "";
      if (!passcode) { els.gradeStatus.textContent = "⚠ Chưa nhập mật khẩu nên Béo chưa gửi bài được."; return; }
      try { localStorage.setItem("beo-grader-passcode", passcode); } catch (_) {}
    }
    els.gradeBtn.disabled = true;
    els.gradeStatus.textContent = "Đang gửi bài cho Béo…";
    try {
      const r = await fetch(SUBMIT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode, title, body }),
      });
      const out = await r.json().catch(() => ({}));
      if (r.ok && out.ok) {
        els.gradeStatus.textContent = "✓ Đã gửi bài cho Béo rồi! Chờ Béo chấm, kết quả tự hiện ở khung bên cạnh nhé.";
        startPolling(code);
        $("resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (out.error === "wrong_passcode") {
        try { localStorage.removeItem("beo-grader-passcode"); } catch (_) {}
        els.gradeStatus.textContent = "⚠ Sai mật khẩu gửi bài. Bấm gửi lại và nhập đúng mật khẩu nhé.";
        return;
      }
      throw new Error("worker " + r.status);
    } catch (_) {
      els.gradeStatus.textContent = "⚠ Gửi tự động chưa được, Béo mở GitHub để bạn bấm Submit như cũ nhé.";
    } finally {
      els.gradeBtn.disabled = false;
    }
  }

  const url = `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  if (url.length > 7500) {
    els.gradeStatus.textContent = "⚠ Bài dài quá để gửi qua link GitHub. Bạn rút gọn bớt, hoặc gửi file trực tiếp cho Béo trong chat nhé.";
    return;
  }
  window.open(url, "_blank");
  els.gradeStatus.textContent = "Đã mở GitHub - bấm Submit new issue ở đó để gửi bài cho Béo nhé.";
  startPolling(code);
  $("resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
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
$("printBtn").addEventListener("click", () => window.print());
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
  els.gradeStatus.textContent = "Đã nạp bài mẫu (cố tình có vài lỗi) - bấm Chấm bài để xem Béo bắt lỗi nhé.";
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
      els.gradeStatus.textContent = "⏰ Hết giờ luyện viết rồi - bấm Chấm bài thôi!"; }
  }, 1000);
});
$("timerReset").addEventListener("click", resetTimer);

/* ---------- khởi tạo ---------- */
refreshCounts(); resetTimer(); renderHistory();
try {
  const codeFromUrl = new URLSearchParams(location.search).get("code");
  const pending = codeFromUrl || localStorage.getItem("beo-grader-pending");
  if (pending) {
    startPolling(pending.toUpperCase());
  } else {
    // Mở lại trang mà không còn mã chờ: tự hiện kết quả bài gần nhất Béo đã chấm
    fetch(`https://api.github.com/repos/${REPO}/issues?state=all&per_page=10&sort=created&direction=desc`)
      .then(r => r.ok ? r.json() : [])
      .then(issues => {
        const latest = issues.find(i => !i.pull_request && (i.title || "").startsWith("[Chấm bài"));
        const m = latest && latest.title.match(/BEO-[A-Z0-9]{6}/);
        if (m) startPolling(m[0], false);
      })
      .catch(() => {});
  }
} catch (_) {}
