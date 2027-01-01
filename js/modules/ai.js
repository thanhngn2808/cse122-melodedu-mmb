/**
 * MelodEdu — Module Trợ lý AI mở rộng (Người 2)
 * File: js/modules/ai.js
 * Nhánh: feat/viz-ai
 *
 * Tuân thủ CHÍNH XÁC luồng 7 bước theo yêu cầu đề bài:
 *  1. Input               — Form nhập chủ đề, loại nội dung (Flashcard / Quiz / Lộ trình), trình độ
 *  2. Validation          — Kiểm tra rỗng, độ dài tối thiểu/tối đa, ký tự hợp lệ, định dạng mục tiêu
 *  3. Processing          — Hiển thị loading spinner + trạng thái phân tích, khóa nút gửi chống double-submit
 *  4. Result              — Trả về kết quả có cấu trúc (kèm nghe thử âm thanh nếu phù hợp)
 *  5. Explanation         — Giải thích lý do gợi ý, liên kết bài học và tiến độ cá nhân
 *  6. Accept/Edit/Reject  — Cho người dùng chọn: Chấp nhận / Chỉnh sửa trực tiếp / Từ chối (có lý do)
 *  7. Save                — Lưu vào js/api.js (POST) hoặc LocalStorage ('melodedu-ai-items-v1')
 *                           và phát sự kiện 'melodedu:ai-saved' để Flashcard/Quiz cập nhật ngay!
 *
 * API Contract tương thích js/api.js (Người 1):
 *  - GET    window.MelodEduAPI.getAiItems()      -> Promise<AiItem[]>
 *  - POST   window.MelodEduAPI.saveAiItem(item)  -> Promise<AiItem>
 *  - DELETE window.MelodEduAPI.deleteAiItem(id)  -> Promise<void>
 */
'use strict';

(function () {
  const AI_ITEMS_KEY = 'melodedu-ai-items-v1';

  const STEPS = [
    { key: 'input', label: '1. Input', desc: 'Nhập yêu cầu' },
    { key: 'validation', label: '2. Validation', desc: 'Kiểm tra' },
    { key: 'processing', label: '3. Processing', desc: 'Đang xử lý' },
    { key: 'result', label: '4. Result', desc: 'Kết quả' },
    { key: 'explanation', label: '5. Explanation', desc: 'Giải thích' },
    { key: 'decision', label: '6. Accept/Edit/Reject', desc: 'Lựa chọn' },
    { key: 'save', label: '7. Save', desc: 'Lưu dữ liệu' }
  ];

  const KIND_LABELS = {
    flashcard: 'Thẻ Flashcard ghi nhớ',
    quiz: 'Câu hỏi trắc nghiệm',
    study_plan: 'Lộ trình luyện tập 3 ngày'
  };

  const STATUS_LABELS = {
    accepted: 'Đã chấp nhận',
    edited: 'Đã chỉnh sửa & lưu',
    rejected: 'Đã từ chối'
  };

  const state = {
    stepIndex: 0, // 0..6
    form: { kind: 'flashcard', topic: '', level: 'Cơ bản', goal: '' },
    errors: {},
    errorBanner: '',
    processing: false,
    draft: null,
    decision: null, // null | 'accepted' | 'editing' | 'edited' | 'rejected'
    rejectReason: '',
    savedItems: [],
    bound: false
  };

  function safeIcon(name) {
    if (typeof window.icon === 'function') return window.icon(name);
    return `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }

  function safeEscape(value) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(value);
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function notify(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
  }

  function loadLocalItems() {
    try {
      const list = JSON.parse(localStorage.getItem(AI_ITEMS_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function saveLocalItems(items) {
    try { localStorage.setItem(AI_ITEMS_KEY, JSON.stringify(items)); } catch { /* ignore */ }
  }

  async function fetchSavedItems() {
    try {
      const api = window.MelodEduAPI || window.API;
      if (api && typeof api.getAiItems === 'function') {
        const res = await api.getAiItems();
        if (Array.isArray(res)) {
          state.savedItems = res;
          saveLocalItems(res);
          return;
        }
      }
    } catch { /* fallback */ }
    state.savedItems = loadLocalItems();
  }

  async function persistItem(item) {
    state.savedItems.unshift(item);
    saveLocalItems(state.savedItems);
    try {
      const api = window.MelodEduAPI || window.API;
      if (api && typeof api.saveAiItem === 'function') {
        await api.saveAiItem(item);
      }
    } catch { /* fallback already saved locally */ }
    window.dispatchEvent(new CustomEvent('melodedu:ai-saved', { detail: item }));
  }

  async function removeItem(id) {
    state.savedItems = state.savedItems.filter((it) => it.id !== id);
    saveLocalItems(state.savedItems);
    try {
      const api = window.MelodEduAPI || window.API;
      if (api && typeof api.deleteAiItem === 'function') {
        await api.deleteAiItem(id);
      }
    } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('melodedu:ai-saved', { detail: { deleted: id } }));
    render();
    notify('Đã xóa mục AI đã lưu.');
  }

  function readLearnerContext() {
    const p = (typeof progress !== 'undefined' && progress) ? progress : {};
    const done = Array.isArray(p.completedLessons) ? p.completedLessons.length : 0;
    const quizBest = Number(p.quizBest) || 0;
    const earBest = Number(p.earBest) || 0;
    return { done, quizBest, earBest };
  }

  // Bước 2: Validation
  function validateForm(form) {
    const errors = {};
    const topic = String(form.topic || '').trim();
    const goal = String(form.goal || '').trim();

    if (!topic) {
      errors.topic = 'Vui lòng nhập chủ đề hoặc từ khóa âm nhạc (không để trống).';
    } else if (topic.length < 4) {
      errors.topic = 'Chủ đề cần tối thiểu 4 ký tự để AI đủ ngữ cảnh.';
    } else if (topic.length > 140) {
      errors.topic = 'Chủ đề tối đa 140 ký tự.';
    } else if (/[<>]/.test(topic)) {
      errors.topic = 'Chủ đề không được chứa ký tự HTML (< hoặc >).';
    }

    if (goal && (goal.length > 160 || /[<>]/.test(goal))) {
      errors.goal = 'Mục tiêu tối đa 160 ký tự và không chứa ký tự < hoặc >.';
    }

    if (!KIND_LABELS[form.kind]) {
      errors.kind = 'Loại nội dung không hợp lệ.';
    }

    return errors;
  }

  // Bước 4 & 5: Sinh kết quả + giải thích theo chủ đề thực tế của học sinh
  function synthesizeRecommendation(form) {
    const rawTopic = form.topic.trim();
    const lower = rawTopic.toLowerCase();
    const level = form.level || 'Cơ bản';
    const ctx = readLearnerContext();

    // Nhận diện ngữ cảnh âm nhạc thông minh
    let detected = 'general';
    if (/hợp âm|chord|trưởng|thứ|đô trưởng|triad/.test(lower)) detected = 'chord';
    else if (/nhịp|phách|bpm|4\/4|3\/4|rhythm|metronome/.test(lower)) detected = 'rhythm';
    else if (/quãng|interval|nửa cung|tần số|cao độ|pitch/.test(lower)) detected = 'interval';
    else if (/thở|hơi|thanh nhạc|hát|giọng|khởi động|luyện giọng/.test(lower)) detected = 'vocal';
    else if (/khuông|đọc nhạc|khóa sol|nốt|solfege|piano/.test(lower)) detected = 'reading';

    const lessonLinkMap = {
      chord: 'Bài 5: Solfege & hợp âm đầu tiên · Sơ đồ Vòng tròn bậc năm',
      rhythm: 'Bài 4: Nhịp & độ dài nốt · Luyện tai → Gõ nhịp',
      interval: 'Bài 3: Cao độ, nửa cung & quãng · Sơ đồ Sóng âm',
      vocal: 'Bài 6: Kỹ thuật hát cho người mới · Phòng luyện giọng',
      reading: 'Bài 2: Nốt nhạc & dòng khuông · Sơ đồ Khuông Sol',
      general: 'Lộ trình Thanh nhạc cơ bản · Flashcard nhạc lý'
    };

    const audioMap = {
      chord: { midis: [60, 64, 67], kind: 'chord', label: 'Nghe minh họa hợp âm C' },
      interval: { midis: [60, 67], kind: 'pair', label: 'Nghe quãng 5 (C4 → G4)' },
      reading: { midis: [64, 67, 71, 74, 77], kind: 'seq', label: 'Nghe Mi–Sol–Si–Re–Fa' },
      rhythm: null,
      vocal: null,
      general: { midis: [60, 62, 64, 67], kind: 'seq', label: 'Nghe cụm nốt mẫu' }
    };

    let content;
    let explanation;

    if (form.kind === 'flashcard') {
      const presets = {
        chord: {
          front: `Cách phân biệt nhanh hợp âm Trưởng & Thứ (${rawTopic})`,
          hint: 'Chú ý bậc 3 tính từ nốt gốc',
          back: 'Hợp âm Trưởng có bậc 3 cách nốt gốc 4 nửa cung (nghe sáng, vui). Hợp âm Thứ hạ bậc 3 xuống còn 3 nửa cung (nghe trầm, sâu).',
          example: 'C trưởng: C–E–G · C thứ: C–E♭–G · Am: A–C–E'
        },
        rhythm: {
          front: `Nguyên tắc giữ vững "${rawTopic}"`,
          hint: 'Bắt đầu chậm với metronome 60–75 BPM',
          back: 'Đếm đều phách 1–2–3–4 (nhấn nhẹ phách 1), tách riêng từng động tác vỗ tay trước khi ghép giai điệu hoặc trống.',
          example: 'Nốt tròn = 4 phách · Trắng = 2 · Đen = 1 · Móc đơn = ½'
        },
        interval: {
          front: `Mẹo ghi nhớ nhanh "${rawTopic}"`,
          hint: 'Gắn khoảng cách nửa cung với bài hát quen thuộc',
          back: 'Đếm số nửa cung từ nốt gốc lên nốt đích: quãng 3 trưởng = 4 nửa cung, quãng 4 = 5, quãng 5 = 7, quãng 8 = 12 (gấp đôi tần số).',
          example: 'Ví dụ: Do → Sol là quãng 5 đúng (C4 → G4).'
        },
        vocal: {
          front: `Kỹ thuật cốt lõi khi luyện "${rawTopic}"`,
          hint: 'Thoải mái vai & kiểm soát hơi thở',
          back: 'Hít bằng bụng (bụng nở nhẹ, vai không nhấc), mở khẩu hình tự nhiên, hát âm lượng vừa phải và ngừng nghỉ nếu cổ họng mỏi.',
          example: 'Thử bài thở 4 giây hít vào – 4 giây thở ra × 3 vòng.'
        },
        reading: {
          front: `Cách đọc nhanh "${rawTopic}" trên khuông Sol`,
          hint: 'Nhớ mốc khóa Sol nằm trên dòng thứ 2 (G4)',
          back: '5 dòng từ dưới lên: Mi – Sol – Si – Re – Fa (E–G–B–D–F). 4 khe từ dưới lên: Fa – La – Do – Mi (F–A–C–E).',
          example: 'C4 (Do giữa) nằm trên dòng kẻ phụ ngay dưới khuông.'
        },
        general: {
          front: `${rawTopic} — Điểm cốt lõi cần nhớ (${level})`,
          hint: `Chủ đề tự chọn · trình độ ${level}`,
          back: `Với chủ đề "${rawTopic}", hãy bắt đầu bằng việc nghe mẫu chậm, phân tích từng yếu tố (cao độ – trường độ – màu sắc) rồi thực hành lặp lại 5 phút mỗi ngày.`,
          example: form.goal ? `Mục tiêu bạn đặt: ${form.goal}` : 'Gợi ý: kết hợp học lý thuyết với luyện tai trên MelodEdu.'
        }
      };
      content = { topic: rawTopic, ...presets[detected] };
      explanation = `AI phân loại yêu cầu "${rawTopic}" ở mức ${level} và tạo thẻ mặt trước dạng gợi mở + mặt sau ngắn gọn dễ nhớ. Tiến độ hiện tại của bạn: ${ctx.done} bài đã học, điểm quiz cao nhất ${ctx.quizBest}/10. Liên kết nên học kèm: ${lessonLinkMap[detected]}.`;
    } else if (form.kind === 'quiz') {
      const qPresets = {
        chord: {
          question: `Liên quan đến "${rawTopic}", đặc điểm nào đúng với hợp âm Thứ (Minor)?`,
          options: ['Bậc 3 cách nốt gốc 3 nửa cung', 'Bậc 3 cách nốt gốc 4 nửa cung', 'Chỉ gồm 2 nốt giống nhau', 'Luôn có dấu thăng'],
          answer: 0,
          explanation: 'Hợp âm Thứ có quãng 3 thứ (3 nửa cung) giữa nốt gốc và bậc 3, tạo cảm giác buồn và sâu lắng hơn hợp âm Trưởng.'
        },
        rhythm: {
          question: `Trong nhịp 4/4, khi luyện "${rawTopic}", tổng độ dài các nốt trong 1 ô nhịp bằng bao nhiêu?`,
          options: ['2 phách đen', '3 phách đen', '4 phách đen', '6 phách móc đơn'],
          answer: 2,
          explanation: 'Trong chữ số nhịp 4/4, mỗi ô nhịp luôn có tổng trường độ bằng đúng 4 nốt đen.'
        },
        interval: {
          question: `Xét về "${rawTopic}", khoảng cách từ nốt C4 (Do) đến G4 (Sol) là quãng mấy?`,
          options: ['Quãng 3 trưởng', 'Quãng 4 đúng', 'Quãng 5 đúng', 'Quãng 8 đúng'],
          answer: 2,
          explanation: 'Đếm từ C đến G: C–D–E–F–G là 5 bậc (7 nửa cung), tức quãng 5 đúng.'
        },
        vocal: {
          question: `Khi thực hành "${rawTopic}", dấu hiệu nào cho thấy bạn cần dừng nghỉ và điều chỉnh?`,
          options: ['Vai thả lỏng', 'Hơi thở ra đều', 'Cổ họng căng hoặc khô rát', 'Giữ được cao độ ổn định'],
          answer: 2,
          explanation: 'Khi cổ họng bị căng/đau, bạn đang gồng thanh quản. Hãy dừng lại, uống nước ấm và quay về bài thở bụng nhẹ nhàng.'
        },
        reading: {
          question: `Khi đọc "${rawTopic}" trên khuông khóa Sol, dòng kẻ thứ hai từ dưới lên là nốt nào?`,
          options: ['E4 (Mi)', 'G4 (Sol)', 'B4 (Si)', 'D5 (Re)'],
          answer: 1,
          explanation: 'Khóa Sol ôm quanh dòng kẻ thứ hai từ dưới lên, đánh dấu vị trí cố định của nốt G4 (Sol).'
        },
        general: {
          question: `Khi mới học "${rawTopic}" ở mức ${level}, bước nào giúp tiến bộ an toàn nhất?`,
          options: ['Luyện tốc độ thật nhanh ngay từ đầu', 'Nghe mẫu chậm, chia nhỏ và lặp lại đều đặn', 'Chỉ đọc lý thuyết không nghe âm thanh', 'Bỏ qua kiểm tra nhịp'],
          answer: 1,
          explanation: 'Nghe mẫu chậm và chia nhỏ bài tập giúp não liên kết chính xác giữa ký hiệu và âm thanh thực tế.'
        }
      };
      content = qPresets[detected];
      explanation = `Câu hỏi được biên soạn theo chủ đề "${rawTopic}" ở trình độ ${level} (nhấn mạnh câu giải thích để tránh học vẹt). Bạn hiện có điểm kiểm tra cao nhất ${ctx.quizBest}/10 và luyện tai ${ctx.earBest}/100. Sau khi bạn Save, câu hỏi sẽ tự xuất hiện trong trang Kiểm tra (student-quiz.html). Liên kết học kèm: ${lessonLinkMap[detected]}.`;
    } else {
      const tempo = level === 'Cơ bản' ? '65–75 BPM' : level === 'Trung bình' ? '80–95 BPM' : '100–115 BPM';
      content = {
        title: `Lộ trình 3 ngày: ${rawTopic} (${level})`,
        steps: [
          `Ngày 1 (15 phút): Đọc nhanh lý thuyết (${lessonLinkMap[detected]}) & lật 5 thẻ Flashcard để nắm thuật ngữ.`,
          `Ngày 2 (20 phút): Thực hành nghe & bắt chước ở tốc độ chậm ${tempo}. Kiểm tra bằng sơ đồ SVG/Canvas hoặc metronome.`,
          `Ngày 3 (20 phút): Làm Mini-quiz kiểm tra kiến thức (${form.goal || 'mục tiêu đạt ≥ 8/10'}) và ghi nhận các câu cần ôn lại.`
        ],
        summary: form.goal ? `Mục tiêu ưu tiên: ${form.goal}` : 'Duy trì 15–20 phút/ngày để đạt phản xạ tự nhiên.'
      };
      explanation = `AI đề xuất lộ trình ngắn 3 ngày bám sát mức ${level} (gợi ý tempo ${tempo}) để tránh quá tải. Hiện tại bạn đã hoàn thành ${ctx.done} bài học; lộ trình này kết nối trực tiếp các module Học nhạc → Trực quan hóa → Mini-quiz trên MelodEdu.`;
    }

    return {
      id: `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: form.kind,
      topic: rawTopic,
      level,
      goal: form.goal.trim(),
      content,
      explanation,
      audio: audioMap[detected] || null,
      createdAt: new Date().toISOString()
    };
  }

  function playDraftAudio(audio) {
    if (!audio || typeof window.playTone !== 'function') return;
    if (audio.kind === 'chord') {
      audio.midis.forEach((m, i) => window.playTone(m, 0.9, i * 0.02, 'piano', 0.12));
    } else if (audio.kind === 'pair') {
      window.playTone(audio.midis[0], 0.55, 0, 'sine', 0.14);
      window.playTone(audio.midis[1], 0.7, 0.58, 'sine', 0.14);
    } else if (audio.kind === 'seq') {
      audio.midis.forEach((m, i) => window.playTone(m, 0.42, i * 0.32, 'sine', 0.13));
    }
  }

  function renderStepper() {
    return `
      <ol class="ai-stepper" aria-label="Tiến trình 7 bước trợ lý AI">
        ${STEPS.map((s, idx) => {
          const cls = idx < state.stepIndex ? 'done' : idx === state.stepIndex ? 'current' : '';
          return `<li class="ai-step ${cls}" ${idx === state.stepIndex ? 'aria-current="step"' : ''}><span>${safeEscape(s.label)}</span><small>${safeEscape(s.desc)}</small></li>`;
        }).join('')}
      </ol>`;
  }

  function renderResultBody(draft) {
    if (!draft) return '';
    const c = draft.content;
    if (draft.kind === 'flashcard') {
      return `
        <div class="ai-result-card">
          <div class="ai-result-head">
            <span class="viz-tag lime">FLASHCARD ĐỀ XUẤT</span>
            <span>${safeEscape(draft.level)}</span>
          </div>
          <h4>${safeEscape(c.front)}</h4>
          ${c.hint ? `<p class="ai-result-muted"><strong>Gợi ý:</strong> ${safeEscape(c.hint)}</p>` : ''}
          <p class="ai-result-main"><strong>Mặt sau:</strong> ${safeEscape(c.back)}</p>
          ${c.example ? `<p class="ai-result-example">${safeEscape(c.example)}</p>` : ''}
        </div>`;
    }
    if (draft.kind === 'quiz') {
      return `
        <div class="ai-result-card">
          <div class="ai-result-head">
            <span class="viz-tag lime">CÂU HỎI TRẮC NGHIỆM</span>
            <span>${safeEscape(draft.level)}</span>
          </div>
          <h4>${safeEscape(c.question)}</h4>
          <ul class="ai-quiz-preview">
            ${c.options.map((opt, idx) => `<li class="${idx === c.answer ? 'correct' : ''}"><strong>${String.fromCharCode(65 + idx)}.</strong> ${safeEscape(opt)}${idx === c.answer ? ' <em>(đáp án đúng)</em>' : ''}</li>`).join('')}
          </ul>
          <p class="ai-result-muted"><strong>Giải thích câu:</strong> ${safeEscape(c.explanation)}</p>
        </div>`;
    }
    return `
      <div class="ai-result-card">
        <div class="ai-result-head">
          <span class="viz-tag lime">LỘ TRÌNH LUYỆN TẬP</span>
          <span>${safeEscape(draft.level)}</span>
        </div>
        <h4>${safeEscape(c.title)}</h4>
        <ol class="ai-plan-list">
          ${c.steps.map((s) => `<li>${safeEscape(s)}</li>`).join('')}
        </ol>
        ${c.summary ? `<p class="ai-result-example">${safeEscape(c.summary)}</p>` : ''}
      </div>`;
  }

  function renderEditor(draft) {
    const c = draft.content;
    if (draft.kind === 'flashcard') {
      return `
        <form class="ai-edit-form" id="ai-edit-form">
          <label class="field-label" for="ai-edit-front">Mặt trước (câu hỏi / khái niệm)</label>
          <input class="text-input" id="ai-edit-front" value="${safeEscape(c.front)}" required>
          <label class="field-label" for="ai-edit-back">Mặt sau (đáp án / giải thích)</label>
          <textarea class="text-input" id="ai-edit-back" rows="3" required>${safeEscape(c.back)}</textarea>
          <label class="field-label" for="ai-edit-example">Ví dụ minh họa</label>
          <input class="text-input" id="ai-edit-example" value="${safeEscape(c.example || '')}">
          <div class="ai-decision-actions">
            <button class="button button-lime" type="submit">${safeIcon('check')} Lưu bản đã chỉnh sửa</button>
            <button class="button button-outline" type="button" id="ai-edit-cancel">Hủy sửa</button>
          </div>
        </form>`;
    }
    if (draft.kind === 'quiz') {
      return `
        <form class="ai-edit-form" id="ai-edit-form">
          <label class="field-label" for="ai-edit-q">Nội dung câu hỏi</label>
          <input class="text-input" id="ai-edit-q" value="${safeEscape(c.question)}" required>
          <label class="field-label" for="ai-edit-opts">4 lựa chọn (mỗi dòng 1 lựa chọn)</label>
          <textarea class="text-input" id="ai-edit-opts" rows="4" required>${safeEscape(c.options.join('\n'))}</textarea>
          <label class="field-label" for="ai-edit-ans">Số thứ tự đáp án đúng (1–4)</label>
          <input class="text-input" id="ai-edit-ans" type="number" min="1" max="4" value="${(Number(c.answer) || 0) + 1}" required>
          <label class="field-label" for="ai-edit-exp">Giải thích đáp án</label>
          <textarea class="text-input" id="ai-edit-exp" rows="2">${safeEscape(c.explanation || '')}</textarea>
          <div class="ai-decision-actions">
            <button class="button button-lime" type="submit">${safeIcon('check')} Lưu câu hỏi đã sửa</button>
            <button class="button button-outline" type="button" id="ai-edit-cancel">Hủy sửa</button>
          </div>
        </form>`;
    }
    return `
      <form class="ai-edit-form" id="ai-edit-form">
        <label class="field-label" for="ai-edit-title">Tiêu đề lộ trình</label>
        <input class="text-input" id="ai-edit-title" value="${safeEscape(c.title)}" required>
        <label class="field-label" for="ai-edit-steps">Các bước (mỗi dòng 1 bước)</label>
        <textarea class="text-input" id="ai-edit-steps" rows="4" required>${safeEscape(c.steps.join('\n'))}</textarea>
        <div class="ai-decision-actions">
          <button class="button button-lime" type="submit">${safeIcon('check')} Lưu lộ trình đã sửa</button>
          <button class="button button-outline" type="button" id="ai-edit-cancel">Hủy sửa</button>
        </div>
      </form>`;
  }

  function renderSavedHistory() {
    if (!state.savedItems.length) {
      return '<p class="teacher-empty">Chưa có nội dung AI nào được lưu. Hãy hoàn tất 7 bước phía trên để lưu mục đầu tiên.</p>';
    }
    return `
      <div class="ai-saved-list">
        ${state.savedItems.map((it) => {
          const title = it.kind === 'flashcard' ? it.content?.front : it.kind === 'quiz' ? it.content?.question : it.content?.title;
          const badgeCls = it.status === 'rejected' ? 'rejected' : 'approved';
          return `
            <div class="ai-saved-item">
              <div class="ai-saved-copy">
                <strong>${safeEscape(title || it.topic)}</strong>
                <small>${safeEscape(KIND_LABELS[it.kind] || it.kind)} · ${safeEscape(it.level || 'Cơ bản')} · ${new Date(it.savedAt || it.createdAt).toLocaleDateString('vi-VN')}${it.rejectReason ? ` · Lý do từ chối: ${safeEscape(it.rejectReason)}` : ''}</small>
              </div>
              <span class="status-badge ${badgeCls}">${safeEscape(STATUS_LABELS[it.status] || it.status)}</span>
              <button class="icon-button ai-delete-btn" type="button" data-ai-delete="${safeEscape(it.id)}" aria-label="Xóa mục" title="Xóa mục">×</button>
            </div>`;
        }).join('')}
      </div>`;
  }

  function render() {
    const root = document.getElementById('ai-app');
    if (!root) return;

    const draftSection = state.processing ? `
      <div class="ai-processing-box" role="status" aria-live="polite">
        <p class="state-loading">AI đang phân tích chủ đề “${safeEscape(state.form.topic)}” ở mức ${safeEscape(state.form.level)} và soạn đề xuất phù hợp…</p>
        <small>Bước 3/7 (Processing) — Đang tạo kết quả &amp; giải thích ngữ cảnh…</small>
      </div>` : state.draft ? `
      <div class="ai-output-grid">
        <div class="ai-panel">
          <div class="ai-section-tag">BƯỚC 4 · RESULT</div>
          ${renderResultBody(state.draft)}
          ${state.draft.audio ? `<button class="button button-outline ai-audio-btn" type="button" id="ai-play-audio">${safeIcon('volume')} ${safeEscape(state.draft.audio.label)}</button>` : ''}
        </div>
        <div class="ai-panel">
          <div class="ai-section-tag">BƯỚC 5 · EXPLANATION</div>
          <p class="ai-explanation-copy">${safeEscape(state.draft.explanation)}</p>
          <div class="ai-section-tag ai-mt">BƯỚC 6 · ACCEPT / EDIT / REJECT</div>
          ${state.decision === 'editing' ? renderEditor(state.draft) : state.decision === 'rejecting' ? `
            <div class="ai-reject-box">
              <label class="field-label" for="ai-reject-reason">Lý do từ chối (tùy chọn)</label>
              <input class="text-input" id="ai-reject-reason" value="${safeEscape(state.rejectReason)}" placeholder="Ví dụ: chưa đúng trọng tâm ôn thi…">
              <div class="ai-decision-actions">
                <button class="button button-outline" type="button" id="ai-reject-confirm">Xác nhận từ chối &amp; lưu phản hồi</button>
                <button class="button button-ghost-dark" type="button" id="ai-reject-cancel">Quay lại</button>
              </div>
            </div>` : `
            <div class="ai-decision-actions">
              <button class="button button-lime" type="button" id="ai-accept">${safeIcon('check')} Accept (Chấp nhận &amp; Lưu)</button>
              <button class="button button-outline" type="button" id="ai-edit">${safeIcon('refresh')} Edit (Chỉnh sửa)</button>
              <button class="button button-ghost-dark" type="button" id="ai-reject">Reject (Từ chối)</button>
            </div>`}
        </div>
      </div>` : '';

    const savedBanner = state.stepIndex === 6 && !state.draft && state.decision ? `
      <div class="ai-saved-banner ${state.decision === 'rejected' ? 'warn' : ''}" role="status">
        ${safeIcon(state.decision === 'rejected' ? 'info' : 'check')}
        <span><strong>Bước 7/7 (Save) hoàn tất!</strong> Trạng thái: ${safeEscape(STATUS_LABELS[state.decision] || 'Đã lưu')}. ${state.form.kind === 'flashcard' && state.decision !== 'rejected' ? 'Thẻ đã tự động đồng bộ vào tab Flashcard!' : state.form.kind === 'quiz' && state.decision !== 'rejected' ? 'Câu hỏi đã sẵn sàng trong trang Kiểm tra!' : 'Lịch sử đã lưu vào bộ nhớ cục bộ.'}</span>
      </div>` : '';

    root.innerHTML = `
      <div class="ai-shell">
        <div class="viz-panel-head">
          <div>
            <span class="mini-label">PHẦN AI MỞ RỘNG · LUỒNG 7 BƯỚC</span>
            <h3>Trợ lý AI soạn học liệu &amp; gợi ý luyện tập</h3>
          </div>
          <span class="viz-tag lavender">Input → Validation → Processing → Result → Explanation → Accept/Edit/Reject → Save</span>
        </div>

        ${renderStepper()}

        <form class="ai-form-card" id="ai-form" novalidate>
          <div class="ai-form-grid">
            <div>
              <label class="field-label" for="ai-kind">Loại nội dung cần tạo</label>
              <select id="ai-kind">
                <option value="flashcard" ${state.form.kind === 'flashcard' ? 'selected' : ''}>Thẻ Flashcard ghi nhớ (đồng bộ sang Flashcard)</option>
                <option value="quiz" ${state.form.kind === 'quiz' ? 'selected' : ''}>Câu hỏi trắc nghiệm (đồng bộ sang Mini-Quiz)</option>
                <option value="study_plan" ${state.form.kind === 'study_plan' ? 'selected' : ''}>Lộ trình luyện tập 3 ngày</option>
              </select>
              ${state.errors.kind ? `<p class="ai-field-error">${safeEscape(state.errors.kind)}</p>` : ''}
            </div>
            <div>
              <label class="field-label" for="ai-level">Trình độ</label>
              <select id="ai-level">
                <option value="Cơ bản" ${state.form.level === 'Cơ bản' ? 'selected' : ''}>Cơ bản</option>
                <option value="Trung bình" ${state.form.level === 'Trung bình' ? 'selected' : ''}>Trung bình</option>
                <option value="Nâng cao" ${state.form.level === 'Nâng cao' ? 'selected' : ''}>Nâng cao</option>
              </select>
            </div>
            <div class="ai-span-2">
              <label class="field-label" for="ai-topic">Chủ đề / câu hỏi cần hỗ trợ *</label>
              <input class="text-input" id="ai-topic" type="text" maxlength="140" value="${safeEscape(state.form.topic)}" placeholder="Ví dụ: phân biệt hợp âm trưởng thứ, giữ nhịp 4/4, thở bụng khi hát…">
              ${state.errors.topic ? `<p class="ai-field-error">${safeEscape(state.errors.topic)}</p>` : ''}
            </div>
            <div class="ai-span-2">
              <label class="field-label" for="ai-goal">Mục tiêu cá nhân (tùy chọn)</label>
              <input class="text-input" id="ai-goal" type="text" maxlength="160" value="${safeEscape(state.form.goal)}" placeholder="Ví dụ: hát đúng cao độ bài Ánh sao nhỏ trong 1 tuần">
              ${state.errors.goal ? `<p class="ai-field-error">${safeEscape(state.errors.goal)}</p>` : ''}
            </div>
          </div>
          ${state.errorBanner ? `<p class="auth-error" role="alert">${safeEscape(state.errorBanner)}</p>` : ''}
          <div class="ai-form-actions">
            <button class="button button-lime" type="submit" id="ai-submit" ${state.processing ? 'disabled' : ''}>
              ${safeIcon(state.processing ? 'refresh' : 'star')}
              <span>${state.processing ? 'Đang xử lý…' : 'Phân tích & tạo đề xuất'}</span>
            </button>
            <button class="button button-ghost-dark" type="button" id="ai-reset" ${state.processing ? 'disabled' : ''}>Làm mới</button>
            <span class="ai-quick-picks">
              Gợi ý nhanh:
              <button type="button" class="viz-filter-chip" data-ai-preset="Phân biệt hợp âm Trưởng và Thứ">Hợp âm</button>
              <button type="button" class="viz-filter-chip" data-ai-preset="Giữ nhịp 4/4 bằng metronome">Nhịp 4/4</button>
              <button type="button" class="viz-filter-chip" data-ai-preset="Kỹ thuật thở bụng khi luyện giọng">Thở bụng</button>
            </span>
          </div>
        </form>

        ${savedBanner}
        ${draftSection}

        <div class="ai-history-block">
          <div class="teacher-list-head">
            <span>LỊCH SỬ &amp; MỤC AI ĐÃ LƯU (${state.savedItems.length})</span>
            <span class="section-note">Lưu qua js/api.js hoặc LocalStorage</span>
          </div>
          ${renderSavedHistory()}
        </div>
      </div>
    `;
  }

  function runAiFlow() {
    if (state.processing) return;
    state.stepIndex = 1; // Validation
    state.errors = validateForm(state.form);
    if (Object.keys(state.errors).length > 0) {
      state.errorBanner = 'Validation chưa đạt: vui lòng kiểm tra lại các trường được báo lỗi phía trên.';
      render();
      return;
    }

    state.errorBanner = '';
    state.draft = null;
    state.decision = null;
    state.rejectReason = '';
    state.processing = true;
    state.stepIndex = 2; // Processing
    render();

    // Mô phỏng thời gian xử lý AI mượt mà & rõ ràng bước Processing
    setTimeout(() => {
      state.processing = false;
      state.draft = synthesizeRecommendation(state.form);
      state.stepIndex = 5; // Result (4) + Explanation (5) đã hiển thị, sẵn sàng bước 6 (Decision)
      state.decision = null;
      render();
      notify('AI đã tạo xong đề xuất. Hãy xem giải thích và chọn Accept / Edit / Reject.');
    }, 900);
  }

  async function finalizeSave(status, editedDraft = null, rejectReason = '') {
    const base = editedDraft || state.draft;
    if (!base) return;
    const saved = {
      ...base,
      status,
      rejectReason: rejectReason || '',
      savedAt: new Date().toISOString()
    };
    await persistItem(saved);
    state.draft = null;
    state.decision = status;
    state.stepIndex = 6; // Save
    render();
    notify(status === 'rejected' ? 'Đã ghi nhận phản hồi từ chối.' : status === 'edited' ? 'Đã lưu bản chỉnh sửa!' : 'Đã chấp nhận và lưu đề xuất AI!');
  }

  function bindEvents() {
    if (state.bound) return;
    const root = document.getElementById('ai-app');
    if (!root) return;
    state.bound = true;

    root.addEventListener('input', (event) => {
      if (event.target.id === 'ai-topic') state.form.topic = event.target.value;
      else if (event.target.id === 'ai-goal') state.form.goal = event.target.value;
      else if (event.target.id === 'ai-reject-reason') state.rejectReason = event.target.value;
    });

    root.addEventListener('change', (event) => {
      if (event.target.id === 'ai-kind') state.form.kind = event.target.value;
      else if (event.target.id === 'ai-level') state.form.level = event.target.value;
    });

    root.addEventListener('submit', (event) => {
      if (event.target.id === 'ai-form') {
        event.preventDefault();
        runAiFlow();
        return;
      }
      if (event.target.id === 'ai-edit-form' && state.draft) {
        event.preventDefault();
        const updated = JSON.parse(JSON.stringify(state.draft));
        if (updated.kind === 'flashcard') {
          const front = (document.getElementById('ai-edit-front')?.value || '').trim();
          const back = (document.getElementById('ai-edit-back')?.value || '').trim();
          const example = (document.getElementById('ai-edit-example')?.value || '').trim();
          if (!front || !back) { notify('Mặt trước và mặt sau không được để trống.'); return; }
          updated.content = { ...updated.content, front, back, example };
        } else if (updated.kind === 'quiz') {
          const question = (document.getElementById('ai-edit-q')?.value || '').trim();
          const options = (document.getElementById('ai-edit-opts')?.value || '').split('\n').map((s) => s.trim()).filter(Boolean);
          const ansNum = Number(document.getElementById('ai-edit-ans')?.value) || 1;
          const explanation = (document.getElementById('ai-edit-exp')?.value || '').trim();
          if (!question || options.length < 2) { notify('Cần nhập câu hỏi và ít nhất 2 lựa chọn.'); return; }
          updated.content = { question, options, answer: Math.max(0, Math.min(options.length - 1, ansNum - 1)), explanation };
        } else {
          const title = (document.getElementById('ai-edit-title')?.value || '').trim();
          const steps = (document.getElementById('ai-edit-steps')?.value || '').split('\n').map((s) => s.trim()).filter(Boolean);
          if (!title || !steps.length) { notify('Cần tiêu đề và ít nhất 1 bước lộ trình.'); return; }
          updated.content = { ...updated.content, title, steps };
        }
        finalizeSave('edited', updated);
      }
    });

    root.addEventListener('click', (event) => {
      const preset = event.target.closest('[data-ai-preset]');
      if (preset) {
        state.form.topic = preset.dataset.aiPreset;
        state.errors = {};
        state.errorBanner = '';
        render();
        return;
      }
      if (event.target.closest('#ai-reset')) {
        state.stepIndex = 0;
        state.form = { kind: state.form.kind, topic: '', level: 'Cơ bản', goal: '' };
        state.errors = {};
        state.errorBanner = '';
        state.draft = null;
        state.decision = null;
        state.rejectReason = '';
        render();
        return;
      }
      if (event.target.closest('#ai-play-audio') && state.draft?.audio) {
        playDraftAudio(state.draft.audio);
        return;
      }
      if (event.target.closest('#ai-accept')) { finalizeSave('accepted'); return; }
      if (event.target.closest('#ai-edit')) { state.decision = 'editing'; render(); return; }
      if (event.target.closest('#ai-edit-cancel')) { state.decision = null; render(); return; }
      if (event.target.closest('#ai-reject')) { state.decision = 'rejecting'; render(); return; }
      if (event.target.closest('#ai-reject-cancel')) { state.decision = null; render(); return; }
      if (event.target.closest('#ai-reject-confirm')) { finalizeSave('rejected', null, state.rejectReason.trim()); return; }

      const del = event.target.closest('[data-ai-delete]');
      if (del) removeItem(del.dataset.aiDelete);
    });
  }

  async function init() {
    const root = document.getElementById('ai-app');
    if (!root) return;
    bindEvents();
    await fetchSavedItems();
    render();
  }

  window.MelodEduAI = {
    init,
    render
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
