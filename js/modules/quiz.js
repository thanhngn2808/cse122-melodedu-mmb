/**
 * MelodEdu — Module Mini-Quiz kiến thức âm nhạc (Người 2)
 * File: js/modules/quiz.js
 * Nhánh: feat/viz-ai
 *
 * Tính năng:
 *  - Lấy dữ liệu câu hỏi từ hàm GET của js/api.js (Người 1) -> db.json -> mock cục bộ
 *  - Tự động tích hợp câu hỏi trắc nghiệm do Trợ lý AI tạo & người dùng đã Accept/Edit & Save
 *  - Lọc theo chủ đề, chọn số câu (5 / 10 / tất cả), hỗ trợ nghe âm thanh minh họa
 *  - Chấm điểm tự động, vòng điểm kết quả (--deg), hiển thị đáp án đúng + giải thích
 *  - Lưu kết quả vào progress.quizAttempts (LocalStorage) & gọi POST API nếu có
 *
 * API Contract tương thích js/api.js (Người 1):
 *  - GET  window.MelodEduAPI.getQuizQuestions() -> Promise<QuizQuestion[]>
 *  - POST window.MelodEduAPI.saveQuizResult(payload) -> Promise<void>
 */
'use strict';

(function () {
  const AI_ITEMS_KEY = 'melodedu-ai-items-v1';

  const DEFAULT_QUIZ_QUESTIONS = [
    { id: 'q-01', topic: 'ÂM THANH', question: 'Điều gì tạo nên âm thanh?', options: ['Sự rung động', 'Ánh sáng', 'Màu sắc', 'Khoảng cách'], answer: 0, explanation: 'Âm thanh hình thành khi một vật thể rung động và làm môi trường xung quanh dao động.' },
    { id: 'q-02', topic: 'ĐỌC NHẠC', question: 'Trong khuôn nhạc Sol, 5 dòng khuông từ dưới lên là gì?', options: ['Do Re Mi Fa Sol', 'Mi Sol Si Re Fa', 'Fa La Do Mi Sol', 'Sol La Si Do Re'], answer: 1, explanation: 'Thứ tự nốt trên 5 dòng khuông từ dưới lên là E – G – B – D – F: Mi – Sol – Si – Re – Fa.', demo: { kind: 'seq', midis: [64, 67, 71, 74, 77], label: 'Nghe 5 nốt trên dòng' } },
    { id: 'q-03', topic: 'CAO ĐỘ', question: 'C4 và C5 cách nhau bao nhiêu quãng?', options: ['Quãng 4', 'Quãng 5', 'Quãng 8', 'Quãng 12'], answer: 2, explanation: 'C4 đến C5 là một quãng tám. Tần số của C5 gấp đôi C4.', demo: { kind: 'pair', midis: [60, 72], label: 'Nghe C4 & C5' } },
    { id: 'q-04', topic: 'NHỊP ĐIỆU', question: 'Trong chữ số nhịp 4/4, nốt tròn dài bao nhiêu phách?', options: ['1 phách', '2 phách', '4 phách', '8 phách'], answer: 2, explanation: 'Nốt tròn chiếm trọn một ô 4/4, tức 4 phách; nốt trắng dài 2 phách và nốt đen dài 1 phách.' },
    { id: 'q-05', topic: 'HỢP ÂM', question: 'Hợp âm Đô trưởng gồm những nốt nào?', options: ['Do – Mi – Sol', 'Do – Fa – La', 'Re – Fa – La', 'Sol – Si – Re'], answer: 0, explanation: 'Hợp âm C trưởng gồm C – E – G, tương ứng Do – Mi – Sol.', demo: { kind: 'chord', midis: [60, 64, 67], label: 'Nghe hợp âm C' } },
    { id: 'q-06', topic: 'CAO ĐỘ', question: 'Cặp nốt nào chỉ cách nhau nửa cung?', options: ['Do – Re', 'Mi – Fa', 'Sol – La', 'La – Si'], answer: 1, explanation: 'Mi (E) sang Fa (F) là nửa cung; trên piano không có phím đen nằm giữa hai nốt này.', demo: { kind: 'pair', midis: [64, 65], label: 'Nghe Mi – Fa' } },
    { id: 'q-07', topic: 'KỸ THUẬT HÁT', question: 'Cách thở nào phù hợp khi hát?', options: ['Nâng vai thật cao', 'Thở nông bằng ngực', 'Hít bằng bụng, thả lỏng vai', 'Giữ hơi thật lâu'], answer: 2, explanation: 'Hít bằng bụng và thả lỏng vai giúp luồng khí đều, thoải mái và hạn chế căng cổ họng.' },
    { id: 'q-08', topic: 'TỰ CHẤM ĐIỂM', question: 'Bạn nhắm nốt A4 nhưng giọng đang cao hơn. Nên làm gì?', options: ['Hát to hơn', 'Hạ cao độ nhẹ nhàng', 'Hát nhanh hơn', 'Ngừng thở'], answer: 1, explanation: 'Khi tín hiệu cao hơn nốt mục tiêu, hãy giảm cao độ một chút, giữ âm lượng nhẹ và cổ họng thư giãn.' },
    { id: 'q-09', topic: 'ĐỌC NHẠC', question: 'Nốt F4 nằm ở đâu trong khuôn nhạc Sol?', options: ['Trên dòng thứ nhất', 'Trong khe thứ nhất', 'Trên dòng thứ năm', 'Ngoài dòng khuông'], answer: 1, explanation: 'Trên dòng E4 là khe F4. Các khe giữa dòng từ dưới lên là F – A – C – E.' },
    { id: 'q-10', topic: 'THỰC HÀNH', question: 'Khi bắt đầu luyện hát, điều nào hợp lý nhất?', options: ['Hát thật to, thật lâu', 'Chỉ hát những nốt khó', 'Khởi động, nghe mẫu và hát nhẹ', 'So sánh với người khác'], answer: 2, explanation: 'Khởi động nhẹ, nghe nốt mẫu rồi hát với âm lượng vừa phải giúp bạn xây nền tảng an toàn và bền vững.' }
  ];

  const state = {
    bank: [],
    dataSource: 'mock',
    topic: 'all',
    limit: 10,
    started: false,
    finished: false,
    questions: [],
    index: 0,
    selected: null,
    answers: [],
    lastResult: null,
    loaded: false,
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

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Lần trước';
    return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  }

  function loadAiQuestions() {
    try {
      const items = JSON.parse(localStorage.getItem(AI_ITEMS_KEY) || '[]');
      if (!Array.isArray(items)) return [];
      const out = [];
      items.forEach((item) => {
        if (!item || item.kind !== 'quiz' || item.status === 'rejected') return;
        const c = item.content || {};
        if (c.question && Array.isArray(c.options) && c.options.length >= 2) {
          out.push({
            id: `ai-${item.id}`,
            topic: 'AI ĐỀ XUẤT',
            question: c.question,
            options: c.options,
            answer: Number.isInteger(c.answer) ? c.answer : 0,
            explanation: c.explanation || item.explanation || 'Câu hỏi được tạo và duyệt từ Trợ lý AI.',
            fromAi: true
          });
        }
      });
      return out;
    } catch {
      return [];
    }
  }

  async function fetchQuestions() {
    let base = null;
    let source = 'mock';

    // 1. Ưu tiên hàm GET từ js/api.js của Người 1
    try {
      const api = window.MelodEduAPI || window.API;
      if (api && typeof api.getQuizQuestions === 'function') {
        const res = await api.getQuizQuestions();
        if (Array.isArray(res) && res.length) {
          base = res;
          source = 'api';
        }
      }
    } catch { /* fallback */ }

    // 2. Thử đọc db.json nếu chạy qua server
    if (!base && location.protocol !== 'file:') {
      try {
        const res = await fetch('../db.json', { cache: 'no-store' });
        if (res.ok) {
          const db = await res.json();
          const list = Array.isArray(db?.quizQuestions) ? db.quizQuestions : Array.isArray(db?.questions) ? db.questions : null;
          if (list && list.length) {
            base = list;
            source = 'db.json';
          }
        }
      } catch { /* fallback */ }
    }

    // 3. Fallback mock chuẩn
    if (!base) {
      base = DEFAULT_QUIZ_QUESTIONS;
      source = 'mock';
    }

    const aiQs = loadAiQuestions();
    state.bank = [...aiQs, ...base];
    state.dataSource = source;
  }

  function playDemo(demo) {
    if (!demo || typeof window.playTone !== 'function') return;
    if (demo.kind === 'chord') {
      demo.midis.forEach((m, i) => window.playTone(m, 0.9, i * 0.02, 'piano', 0.12));
    } else if (demo.kind === 'pair') {
      window.playTone(demo.midis[0], 0.55, 0, 'sine', 0.14);
      window.playTone(demo.midis[1], 0.7, 0.58, 'sine', 0.14);
    } else if (demo.kind === 'seq') {
      demo.midis.forEach((m, i) => window.playTone(m, 0.42, i * 0.34, 'sine', 0.13));
    }
  }

  function sourceLabel() {
    if (state.dataSource === 'api') return 'GET js/api.js';
    if (state.dataSource === 'db.json') return 'db.json';
    return 'mock cục bộ (sẵn sàng nối js/api.js)';
  }

  function getProgressObj() {
    return typeof progress !== 'undefined' && progress ? progress : { quizBest: 0, quizAttempts: [] };
  }

  function persistQuizScore(score10, rawCorrect, total) {
    const p = getProgressObj();
    if (!Array.isArray(p.quizAttempts)) p.quizAttempts = [];
    p.quizBest = Math.max(Number(p.quizBest) || 0, score10);
    const attempt = { date: new Date().toISOString(), score: score10, rawCorrect, total, topic: state.topic };
    p.quizAttempts.unshift({ date: attempt.date, score: score10 });
    p.quizAttempts = p.quizAttempts.slice(0, 8);
    if (typeof window.saveProgress === 'function') window.saveProgress();
    if (typeof window.renderProgress === 'function') window.renderProgress();

    // Gửi lên tầng API của Người 1 nếu đã có
    try {
      const api = window.MelodEduAPI || window.API;
      if (api && typeof api.saveQuizResult === 'function') {
        Promise.resolve(api.saveQuizResult(attempt)).catch(() => { /* ignore */ });
      }
    } catch { /* ignore */ }
  }

  function filteredPool() {
    if (state.topic === 'all') return state.bank;
    return state.bank.filter((q) => q.topic === state.topic);
  }

  function renderIntro(root) {
    const p = getProgressObj();
    const attempts = (p.quizAttempts || []).slice(0, 3);
    const topics = ['all', ...new Set(state.bank.map((q) => q.topic))];
    const pool = filteredPool();
    const effectiveCount = state.limit === 0 ? pool.length : Math.min(state.limit, pool.length);

    root.innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-intro">
          <div class="quiz-intro-main">
            <div>
              <span class="mini-label">${pool.length} CÂU TRONG NGÂN HÀNG · ${safeEscape(sourceLabel().toUpperCase())}</span>
              <h2>Một bài kiểm tra nhẹ,<br>không áp lực.</h2>
              <p>Chọn chủ đề và số câu bạn muốn ôn. Mỗi câu đều chấm tự động, có đáp án và giải thích chi tiết.</p>

              <div class="quiz-config-row">
                <label class="quiz-config-field">
                  <span>Chủ đề</span>
                  <select id="quiz-topic-select" aria-label="Chọn chủ đề kiểm tra">
                    ${topics.map((t) => `<option value="${safeEscape(t)}" ${state.topic === t ? 'selected' : ''}>${t === 'all' ? `Tất cả (${state.bank.length} câu)` : safeEscape(t)}</option>`).join('')}
                  </select>
                </label>
                <label class="quiz-config-field">
                  <span>Số câu</span>
                  <select id="quiz-limit-select" aria-label="Chọn số lượng câu hỏi">
                    <option value="5" ${state.limit === 5 ? 'selected' : ''}>5 câu (nhanh)</option>
                    <option value="10" ${state.limit === 10 ? 'selected' : ''}>10 câu (chuẩn)</option>
                    <option value="0" ${state.limit === 0 ? 'selected' : ''}>Toàn bộ (${pool.length} câu)</option>
                  </select>
                </label>
              </div>

              <div class="quiz-intro-meta">
                <span>${safeIcon('clipboard')} ${effectiveCount} câu hỏi</span>
                <span>${safeIcon('clock')} Không giới hạn thời gian</span>
              </div>
              <div class="quiz-intro-actions">
                <button class="button button-dark" type="button" id="quiz-start" ${effectiveCount === 0 ? 'disabled' : ''}>Bắt đầu bài kiểm tra ${safeIcon('arrow')}</button>
                <a class="button button-outline" href="student-learning.html#viz-ai-hub">${safeIcon('book')} Ôn bằng Flashcard &amp; AI</a>
              </div>
            </div>
            <div class="quiz-illustration">${safeIcon('trophy')}</div>
          </div>
          <div class="quiz-intro-footer">
            <span>Bạn có thể làm lại bất kỳ lúc nào.</span>
            <span>Kết quả đồng bộ vào trang chủ &amp; lưu lịch sử.</span>
          </div>
        </div>
        ${attempts.length ? `
          <div class="quiz-history">
            <h3>Những lần gần đây</h3>
            <div class="history-row">
              ${attempts.map((a) => `<div class="history-card"><small>${safeEscape(formatDate(a.date))}</small><strong>${a.score}/10</strong></div>`).join('')}
            </div>
          </div>` : ''}
      </div>`;
  }

  function renderQuestion(root) {
    const q = state.questions[state.index];
    const pct = Math.round((state.index / state.questions.length) * 100);
    root.innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-question-card">
          <div class="quiz-topline">
            <span>CÂU HỎI ${state.index + 1} / ${state.questions.length}</span>
            <strong>${pct}% hoàn thành</strong>
          </div>
          <div class="progress-track"><span data-w="${pct}"></span></div>
          <span class="quiz-question-topic">${safeEscape(q.topic)}${q.fromAi ? ' · TỪ TRỢ LÝ AI' : ''}</span>
          <h2>${safeEscape(q.question)}</h2>
          ${q.demo ? `<button class="button button-outline quiz-demo-btn" type="button" id="quiz-play-demo">${safeIcon('volume')} ${safeEscape(q.demo.label || 'Nghe gợi ý')}</button>` : ''}
          <div class="quiz-options" role="group" aria-label="Chọn một đáp án">
            ${q.options.map((opt, idx) => `
              <button class="quiz-option ${state.selected === idx ? 'selected' : ''}" type="button" data-quiz-option="${idx}" aria-pressed="${state.selected === idx}">
                <span class="quiz-option-letter">${String.fromCharCode(65 + idx)}</span>
                <span>${safeEscape(opt)}</span>
              </button>`).join('')}
          </div>
          <div class="quiz-question-footer">
            <span>${state.selected === null ? 'Chọn một đáp án để tiếp tục' : 'Bạn có thể đổi đáp án trước khi sang câu mới'}</span>
            <button class="button button-dark" type="button" id="quiz-next">${state.index === state.questions.length - 1 ? 'Xem kết quả' : 'Câu tiếp theo'} ${safeIcon('arrow')}</button>
          </div>
        </div>
      </div>`;
    if (typeof window.applyProgressVars === 'function') window.applyProgressVars(root);
    else root.querySelectorAll('[data-w]').forEach((el) => el.style.setProperty('--w', `${el.dataset.w}%`));
  }

  function renderResults(root) {
    const res = state.lastResult;
    if (!res) { renderIntro(root); return; }
    const { score10, correctCount, total } = res;
    const wrongCount = total - correctCount;

    const title = score10 >= 9 ? 'Bạn có một nền tảng rất vững!'
      : score10 >= 7 ? 'Bạn đã hiểu khá nhiều rồi.'
      : score10 >= 5 ? 'Một khởi đầu thật tốt.'
      : 'Hãy cùng ôn lại từng bước nhé.';
    const message = score10 >= 8
      ? 'Những kiến thức cốt lõi đã rõ ràng. Tiếp tục luyện giọng hoặc mở Flashcard để giữ vững phản xạ.'
      : 'Xem lại các câu chưa đúng bên dưới. Bạn có thể ôn riêng những câu sai ngay lập tức.';

    root.innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-results">
          <div class="quiz-result-hero">
            <div class="score-ring" id="score-ring"><span>${score10}<small>/10</small></span></div>
            <div>
              <span class="mini-label">KẾT QUẢ CỦA BẠN · ĐÚNG ${correctCount}/${total} CÂU</span>
              <h2>${title}</h2>
              <p>${message}</p>
            </div>
          </div>
          <h3 class="answer-review-title">Đáp án và giải thích</h3>
          ${state.questions.map((q, i) => {
            const a = state.answers[i];
            const ok = Boolean(a?.correct);
            return `
              <div class="answer-review">
                <span class="answer-status ${ok ? 'correct' : 'wrong'}">${safeIcon(ok ? 'check' : 'refresh')}</span>
                <div>
                  <h4>${i + 1}. ${safeEscape(q.question)}</h4>
                  <p>${ok ? '' : `Đáp án của bạn: <strong>${safeEscape(q.options[a?.selected] || '—')}</strong>. `}Đáp án đúng: <strong>${safeEscape(q.options[q.answer])}</strong>. ${safeEscape(q.explanation)}</p>
                </div>
              </div>`;
          }).join('')}
          <div class="quiz-result-actions">
            <button class="button button-dark" type="button" id="quiz-retry">${safeIcon('refresh')} Làm lại</button>
            ${wrongCount > 0 ? `<button class="button button-outline" type="button" id="quiz-retry-wrong">${safeIcon('target')} Ôn ${wrongCount} câu sai</button>` : ''}
            <button class="button button-ghost-dark" type="button" id="quiz-back-intro">Chọn chủ đề khác</button>
            <a class="button button-outline" href="student-practice.html">Luyện giọng ngay ${safeIcon('arrow')}</a>
          </div>
        </div>
      </div>`;

    const ring = document.getElementById('score-ring');
    if (ring) ring.style.setProperty('--deg', `${score10 * 36}deg`);
  }

  function render() {
    const root = document.getElementById('quiz-app');
    if (!root) return;
    if (!state.started) renderIntro(root);
    else if (state.finished) renderResults(root);
    else renderQuestion(root);
  }

  function startQuiz(customList = null) {
    const pool = customList || filteredPool();
    if (!pool.length) { notify('Không có câu hỏi nào trong chủ đề đã chọn.'); return; }
    const count = customList ? customList.length : (state.limit === 0 ? pool.length : Math.min(state.limit, pool.length));
    state.questions = pool.slice(0, count);
    state.started = true;
    state.finished = false;
    state.index = 0;
    state.selected = null;
    state.answers = [];
    state.lastResult = null;
    render();
  }

  function finishQuiz() {
    const total = state.questions.length;
    const correctCount = state.answers.filter((a) => a.correct).length;
    const score10 = total ? Math.round((correctCount / total) * 10) : 0;
    state.lastResult = { score10, correctCount, total };
    state.finished = true;
    persistQuizScore(score10, correctCount, total);
    notify(`Hoàn thành! Bạn đạt ${score10}/10 (${correctCount}/${total} câu đúng).`);
    render();
  }

  function bindEvents() {
    if (state.bound) return;
    const root = document.getElementById('quiz-app');
    if (!root) return;
    state.bound = true;

    root.addEventListener('change', (event) => {
      if (event.target.id === 'quiz-topic-select') {
        state.topic = event.target.value;
        render();
      } else if (event.target.id === 'quiz-limit-select') {
        state.limit = Number(event.target.value);
        render();
      }
    });

    root.addEventListener('click', (event) => {
      if (event.target.closest('#quiz-start')) { startQuiz(); return; }
      if (event.target.closest('#quiz-play-demo')) {
        const q = state.questions[state.index];
        if (q?.demo) playDemo(q.demo);
        return;
      }
      const opt = event.target.closest('[data-quiz-option]');
      if (opt) {
        state.selected = Number(opt.dataset.quizOption);
        root.querySelectorAll('[data-quiz-option]').forEach((btn) => {
          const active = Number(btn.dataset.quizOption) === state.selected;
          btn.classList.toggle('selected', active);
          btn.setAttribute('aria-pressed', String(active));
        });
        const hint = root.querySelector('.quiz-question-footer > span');
        if (hint) hint.textContent = 'Bạn có thể đổi đáp án trước khi sang câu mới';
        return;
      }
      if (event.target.closest('#quiz-next')) {
        if (state.selected === null) { notify('Hãy chọn một đáp án trước khi tiếp tục.'); return; }
        const q = state.questions[state.index];
        state.answers.push({ selected: state.selected, correct: state.selected === q.answer });
        if (state.index === state.questions.length - 1) finishQuiz();
        else {
          state.index++;
          state.selected = null;
          render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }
      if (event.target.closest('#quiz-retry')) { startQuiz(); return; }
      if (event.target.closest('#quiz-retry-wrong')) {
        const wrongQs = state.questions.filter((_, i) => !state.answers[i]?.correct);
        if (wrongQs.length) startQuiz(wrongQs);
        return;
      }
      if (event.target.closest('#quiz-back-intro')) {
        state.started = false;
        state.finished = false;
        render();
      }
    });
  }

  async function init() {
    const root = document.getElementById('quiz-app');
    if (!root) return;
    bindEvents();
    if (!state.loaded) {
      await fetchQuestions();
      state.loaded = true;
    }
    if (typeof window.renderProgress === 'function') window.renderProgress();
    render();
  }

  window.MelodEduQuiz = {
    init,
    render,
    reload: async () => {
      await fetchQuestions();
      render();
    }
  };

  if (document.body.dataset.page === 'quiz') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})();
