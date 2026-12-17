# 🐱 Béo Chấm Bài — English Essay Grader

Phần mềm web chấm bài viết tiếng Anh / IELTS Writing, làm cho Hải Yến.

**Dùng ngay:** mở trang GitHub Pages của repo này, dán bài viết vào ô (hoặc kéo thả file `.txt` / `.md` / `.docx`), bấm **Chấm bài cho tôi**.

## Tính năng

- **Hai cách nộp bài:** dán trực tiếp, hoặc tải file lên (`.txt`, `.md`, `.docx`). File chỉ đọc ngay trên trình duyệt, không gửi đi đâu.
- **Chấm theo 4 tiêu chí IELTS:** Task Response / Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy — mỗi tiêu chí có band ước tính, thanh điểm và nhận xét bằng tiếng Việt kèm số liệu thật của bài (số từ, số đoạn, từ nối, từ lặp…).
- **Bắt lỗi kiểu chọn A/B:** chỉ ra cụm chưa ổn (informal, lặp từ, sai giới từ, chính tả…), giải thích vì sao, cho 2 cách sửa và đánh dấu ★ cách khuyên dùng.
- **3 việc sửa trước** để tiến tới band mục tiêu, điểm đang làm tốt, lịch sử chấm lưu trên máy, copy/tải báo cáo `.md`.
- **Đồng hồ luyện viết** 20 phút (Task 1) / 40 phút (Task 2), đếm từ trực tiếp, bài mẫu có sẵn để thử.
- **Chế độ AI tùy chọn:** dán API key tương thích OpenAI của chính bạn để AI chấm sâu từng câu. Key chỉ nằm trên trình duyệt của bạn. Không có key vẫn chấm được bằng bộ phân tích có sẵn trong trang.

> Band hiển thị là **ước tính để luyện tập**, không phải điểm IELTS chính thức; có thể lệch khoảng 0.5 band so với giám khảo thật.

## Phương pháp

Dựa trên bộ skill [nexaforgelab/english-skill](https://github.com/nexaforgelab/english-skill):

- `ielts-writing-agent` — khung chấm 4 tiêu chí Task 1/Task 2 và gợi ý cải thiện.
- `writing-coach` — chẩn đoán → điểm mạnh → chỗ cần sửa → kế hoạch nâng band.
- `proofreading-agent` — quét lỗi, phân loại lỗi, giải thích và cho cách sửa.

## Chạy ở máy mình

Không cần cài gì. Mở `index.html` bằng trình duyệt, hoặc:

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

## Cấu trúc

| File | Vai trò |
|---|---|
| `index.html` | Giao diện |
| `styles.css` | Trang trí (tông hồng sữa) |
| `app.js` | Bộ phân tích chấm bài + chế độ AI + đọc file |
| `.github/workflows/pages.yml` | Tự động đăng lên GitHub Pages mỗi khi push |

## Giấy phép

MIT — xem [LICENSE](LICENSE).
