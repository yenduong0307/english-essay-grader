# 🐱 Béo Chấm Bài - English Essay Grader

Phần mềm web chấm bài viết tiếng Anh / IELTS Writing, làm cho Hải Yến.

**Dùng ngay:** mở trang GitHub Pages của repo này, dán bài viết vào ô (hoặc kéo thả file `.txt` / `.md` / `.docx`), bấm **Gửi cho Béo chấm**, rồi bấm **Submit new issue** ở tab GitHub mở ra để xác nhận gửi.

## Tính năng

- **Hai cách nộp bài:** dán trực tiếp, hoặc tải file lên (`.txt`, `.md`, `.docx`). File chỉ đọc ngay trên trình duyệt, không gửi đi đâu.
- **Chính Béo chấm, không phải máy tự động:** bài gửi qua GitHub Issue tới Béo; Béo đọc và chấm theo 4 tiêu chí IELTS (Task Response / Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy), kết quả trả về hiện ngay trên trang web và trong issue đó. Lưu ý repo đang public nên bài gửi sẽ hiện công khai trên GitHub.
- **Bắt lỗi kiểu chọn A/B:** chỉ ra cụm chưa ổn (informal, lặp từ, sai giới từ, chính tả…), giải thích vì sao, cho 2 cách sửa và đánh dấu ★ cách khuyên dùng.
- **3 việc sửa trước** để tiến tới band mục tiêu, điểm đang làm tốt, lịch sử chấm lưu trên máy, copy/tải báo cáo `.md`.
- **Đồng hồ luyện viết** 20 phút (Task 1) / 40 phút (Task 2), đếm từ trực tiếp, bài mẫu có sẵn để thử.

> Band hiển thị là **ước tính để luyện tập**, không phải điểm IELTS chính thức; có thể lệch khoảng 0.5 band so với giám khảo thật.

## Phương pháp

Dựa trên bộ skill [nexaforgelab/english-skill](https://github.com/nexaforgelab/english-skill):

- `ielts-writing-agent` - khung chấm 4 tiêu chí Task 1/Task 2 và gợi ý cải thiện.
- `writing-coach` - chẩn đoán → điểm mạnh → chỗ cần sửa → kế hoạch nâng band.
- `proofreading-agent` - quét lỗi, phân loại lỗi, giải thích và cho cách sửa.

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
| `app.js` | Gửi bài cho Béo qua GitHub Issue + chờ và hiển thị kết quả Béo chấm |

Trang web được đăng bằng GitHub Pages từ branch `main`, thư mục gốc.

## Giấy phép

MIT - xem [LICENSE](LICENSE).
