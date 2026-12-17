// Cloudflare Worker: nhận bài từ web Béo Chấm Bài và tự tạo GitHub Issue,
// để Hải Yến chỉ cần bấm 1 nút, không phải qua trang GitHub bấm Submit nữa.
//
// Cách cài (5 phút, miễn phí):
// 1. Vào dash.cloudflare.com -> Workers & Pages -> Create -> Worker, dán toàn bộ file này, Deploy.
// 2. Vào Settings -> Variables and Secrets, thêm:
//    - GITHUB_TOKEN (Secret): fine-grained token chỉ cấp quyền Issues: Read and write
//      cho đúng repo yenduong0307/english-essay-grader (tạo tại github.com/settings/tokens?type=beta)
//    - PASSCODE (Secret): mật khẩu riêng của Hải Yến, web sẽ hỏi 1 lần rồi nhớ trên máy.
// 3. Gửi địa chỉ worker (dạng https://ten-worker.tai-khoan.workers.dev) cho Béo,
//    Béo gắn vào web là xong.

const REPO = "yenduong0307/english-essay-grader";
const ALLOWED_ORIGIN = "https://yenduong0307.github.io";

export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const json = (obj, status = 200) => new Response(JSON.stringify(obj),
      { status, headers: { ...cors, "Content-Type": "application/json" } });
    const gh = (path) => fetch(`https://api.github.com/repos/${REPO}${path}`, {
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json", "User-Agent": "beo-cham-bai-worker" },
    });
    // Đọc kết quả chấm qua người gác cổng để khỏi bị GitHub giới hạn lượt kiểm tra
    if (request.method === "GET") {
      const url = new URL(request.url);
      if (url.pathname !== "/result") return new Response("Method not allowed", { status: 405, headers: cors });
      const code = url.searchParams.get("code") || "";
      const r = await gh("/issues?state=all&per_page=30&sort=created&direction=desc");
      if (!r.ok) return json({ error: "github", status: r.status }, 502);
      const issues = (await r.json()).filter(i => !i.pull_request && (i.title || "").startsWith("[Chấm bài"));
      const issue = code ? issues.find(i => i.title.includes(code)) : issues[0];
      if (!issue) return json({ found: false });
      const cr = await gh(`/issues/${issue.number}/comments?per_page=50`);
      const comments = cr.ok ? await cr.json() : [];
      const graded = [...comments].reverse().find(c => (c.body || "").startsWith("🐱 BÉO ĐÃ CHẤM"));
      return json({ found: true, number: issue.number, url: issue.html_url,
        code: (issue.title.match(/BEO-[A-Z0-9]{6}/) || [""])[0],
        graded: graded ? graded.body : null });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
    if (request.headers.get("Origin") !== ALLOWED_ORIGIN)
      return new Response("Forbidden", { status: 403, headers: cors });

    let data;
    try { data = await request.json(); } catch { return new Response("Bad JSON", { status: 400, headers: cors }); }
    if (!env.PASSCODE || data.passcode !== env.PASSCODE)
      return new Response(JSON.stringify({ error: "wrong_passcode" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });

    const title = String(data.title || "").slice(0, 200);
    const body = String(data.body || "").slice(0, 60000);
    if (!title.startsWith("[Chấm bài BEO-") || body.length < 100)
      return new Response(JSON.stringify({ error: "bad_submission" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });

    const r = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "beo-cham-bai-worker",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title, body }),
    });
    const out = await r.json().catch(() => ({}));
    return new Response(
      JSON.stringify(r.ok ? { ok: true, number: out.number, url: out.html_url } : { error: "github", status: r.status }),
      { status: r.ok ? 200 : 502, headers: { ...cors, "Content-Type": "application/json" } }
    );
  },
};
