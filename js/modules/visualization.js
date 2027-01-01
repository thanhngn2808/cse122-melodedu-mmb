/**
 * MelodEdu — Module Trực quan hóa kiến thức (Người 2)
 * File: js/modules/visualization.js
 * Nhánh: feat/viz-ai
 *
 * Tính năng:
 *  1. Flashcard lật thẻ 3D (nhạc lý, quãng, hợp âm, nhịp, kỹ thuật hát)
 *     - Lọc theo chủ đề, trộn thẻ, nghe âm thanh minh họa (Web Audio)
 *     - Đánh dấu "Đã nhớ" / "Cần ôn lại" và lưu tiến độ vào LocalStorage
 *     - Tự động nhận thêm flashcard do AI tạo và người dùng đã Accept/Edit & Save
 *  2. Sơ đồ SVG tương tác: Vòng tròn bậc năm (Circle of Fifths)
 *     - 12 giọng Trưởng (vòng ngoài) & 12 giọng Thứ song song (vòng trong)
 *     - Hiển thị số dấu hóa (♯/♭), hóa biểu và hợp âm gần (I – ii – iii – IV – V – vi)
 *     - Bấm cung hoặc hợp âm để phát âm thanh thật qua Web Audio
 *  3. Sơ đồ Khuông nhạc SVG + Sóng âm Canvas thời gian thực
 *     - Chọn nốt từ C4 → C5 để xem vị trí trên khuông Sol, tần số Hz, Solfege
 *     - Vẽ sóng sin chuẩn theo tần số trên <canvas> (tương ứng cao độ)
 *
 * API Contract tương thích js/api.js (Người 1):
 *  - GET  window.MelodEduAPI.getFlashcards()      -> Promise<Flashcard[]>
 *  - Fallback: fetch('../db.json') -> data.flashcards
 *  - Fallback cuối: MOCK_FLASHCARDS
 */
'use strict';

(function () {
  const FLASHCARD_PROGRESS_KEY = 'melodedu-flashcards-progress-v1';
  const AI_ITEMS_KEY = 'melodedu-ai-items-v1';

  const DEFAULT_FLASHCARDS = [
    {
      id: 'fc-01',
      topic: 'Âm thanh',
      level: 'Cơ bản',
      front: 'Cao độ (Pitch) là gì?',
      hint: 'Liên quan đến tần số dao động (Hz)',
      back: 'Cao độ là cảm giác âm trầm hay bổng, do tần số rung động quyết định. Rung càng nhanh (Hz càng cao), âm càng cao.',
      example: 'A4 chuẩn = 440 Hz · C4 = 261.6 Hz · C5 = 523.3 Hz',
      demo: { kind: 'pair', midis: [60, 72], label: 'So sánh C4 & C5' }
    },
    {
      id: 'fc-02',
      topic: 'Đọc nhạc',
      level: 'Cơ bản',
      front: '5 dòng khuông khóa Sol từ dưới lên',
      hint: 'Bắt đầu bằng nốt E4 (Mi)',
      back: 'Thứ tự 5 dòng từ dưới lên là E – G – B – D – F (Mi – Sol – Si – Re – Fa).',
      example: '4 khe giữa các dòng: F – A – C – E (Fa – La – Do – Mi)',
      demo: { kind: 'seq', midis: [64, 67, 71, 74, 77], label: 'Nghe Mi–Sol–Si–Re–Fa' }
    },
    {
      id: 'fc-03',
      topic: 'Quãng',
      level: 'Cơ bản',
      front: 'Cặp nốt tự nhiên nào chỉ cách nhau nửa cung?',
      hint: 'Quan sát các phím đen trên piano',
      back: 'Mi–Fa (E–F) và Si–Do (B–C) chỉ cách nhau nửa cung vì không có phím đen ở giữa.',
      example: 'Các cặp còn lại (Do–Re, Re–Mi, Fa–Sol, Sol–La, La–Si) là 1 cung.',
      demo: { kind: 'seq', midis: [64, 65, 71, 72], label: 'Nghe Mi–Fa & Si–Do' }
    },
    {
      id: 'fc-04',
      topic: 'Quãng',
      level: 'Trung bình',
      front: 'Quãng 5 đúng (Perfect 5th) gồm bao nhiêu nửa cung?',
      hint: 'Ví dụ từ Do (C) đến Sol (G)',
      back: 'Quãng 5 đúng cách nhau 7 nửa cung (tỷ lệ tần số ~3:2), cho cảm giác mở rộng, vững chãi.',
      example: 'C4 → G4 · D4 → A4 · G4 → D5',
      demo: { kind: 'pair', midis: [60, 67], label: 'Nghe quãng 5 (C–G)' }
    },
    {
      id: 'fc-05',
      topic: 'Hợp âm',
      level: 'Cơ bản',
      front: 'Công thức tạo hợp âm Trưởng (Major Triad)',
      hint: 'Thử đếm nửa cung từ nốt gốc',
      back: 'Hợp âm Trưởng gồm nốt gốc + quãng 3 trưởng (4 nửa cung) + quãng 5 đúng (7 nửa cung). Màu sắc sáng và vui.',
      example: 'Đô trưởng (C) = C – E – G (Do – Mi – Sol)',
      demo: { kind: 'chord', midis: [60, 64, 67], label: 'Nghe Đô trưởng (C)' }
    },
    {
      id: 'fc-06',
      topic: 'Hợp âm',
      level: 'Cơ bản',
      front: 'Khác biệt giữa hợp âm Trưởng và Thứ?',
      hint: 'Chỉ khác duy nhất 1 nốt ở giữa',
      back: 'Hợp âm Thứ hạ bậc 3 xuống nửa cung (3 nửa cung thay vì 4), tạo màu sắc buồn, sâu lắng hơn.',
      example: 'La thứ (Am) = A – C – E · Đô thứ (Cm) = C – E♭ – G',
      demo: { kind: 'chord', midis: [57, 60, 64], label: 'Nghe La thứ (Am)' }
    },
    {
      id: 'fc-07',
      topic: 'Nhịp điệu',
      level: 'Cơ bản',
      front: 'Chữ số nhịp 4/4 nghĩa là gì?',
      hint: 'Số trên là số phách, số dưới là đơn vị phách',
      back: 'Mỗi ô nhịp có 4 phách, mỗi phách tương ứng 1 nốt đen (1/4). Phách 1 mạnh nhất, phách 3 mạnh vừa.',
      example: 'Nốt tròn = 4 phách · Nốt trắng = 2 · Nốt đen = 1 · Móc đơn = ½',
      demo: { kind: 'rhythm', beats: 4, label: 'Nghe 4 phách đều' }
    },
    {
      id: 'fc-08',
      topic: 'Thanh nhạc',
      level: 'Cơ bản',
      front: 'Thở bằng bụng (hoành cách mô) khi hát',
      hint: 'Vai giữ nguyên hay nâng lên?',
      back: 'Hít vào nhẹ để bụng và khung sườn mở ra, vai thả lỏng không nâng cao; thở ra đều để giữ cột hơi ổn định.',
      example: 'Mẹo: tập bài thở 4 giây hít vào – 4 giây thở ra đều.',
      demo: null
    },
    {
      id: 'fc-09',
      topic: 'Nhạc lý',
      level: 'Nâng cao',
      front: 'Quy luật dấu thăng (♯) trên vòng tròn bậc năm',
      hint: 'Đi theo chiều kim đồng hồ từ Đô trưởng (C)',
      back: 'Mỗi bước tiến lên quãng 5 (C → G → D → A → E...) tăng thêm 1 dấu thăng: F♯, C♯, G♯, D♯, A♯, E♯, B♯.',
      example: 'G trưởng có 1♯ (F♯) · D trưởng có 2♯ (F♯, C♯)',
      demo: { kind: 'seq', midis: [60, 67, 74], label: 'Nghe bước bậc 5 (C–G–D)' }
    },
    {
      id: 'fc-10',
      topic: 'Thanh nhạc',
      level: 'Trung bình',
      front: 'Đơn vị "cent" khi đo độ lệch cao độ là gì?',
      hint: '1 nửa cung = bao nhiêu cent?',
      back: '1 nửa cung chia thành 100 cent. Độ lệch ±15 cent thường rất chuẩn; ±35 cent là mức luyện tập tốt cho người mới.',
      example: 'Âm cent âm (−) là hát thấp (flat), dương (+) là hát cao (sharp).',
      demo: null
    }
  ];

  // Vòng tròn bậc năm (theo chiều kim đồng hồ từ 12 giờ)
  const CIRCLE_OF_FIFTHS = [
    { major: 'C', minor: 'Am', sig: '0 dấu hóa', sharps: 0, vn: 'Đô trưởng', notes: [60, 64, 67], minorNotes: [57, 60, 64], family: ['C', 'Dm', 'Em', 'F', 'G', 'Am'] },
    { major: 'G', minor: 'Em', sig: '1♯ (F♯)', sharps: 1, vn: 'Sol trưởng', notes: [55, 59, 62], minorNotes: [52, 55, 59], family: ['G', 'Am', 'Bm', 'C', 'D', 'Em'] },
    { major: 'D', minor: 'Bm', sig: '2♯ (F♯, C♯)', sharps: 2, vn: 'Re trưởng', notes: [62, 66, 69], minorNotes: [59, 62, 66], family: ['D', 'Em', 'F♯m', 'G', 'A', 'Bm'] },
    { major: 'A', minor: 'F♯m', sig: '3♯ (F♯, C♯, G♯)', sharps: 3, vn: 'La trưởng', notes: [57, 61, 64], minorNotes: [54, 57, 61], family: ['A', 'Bm', 'C♯m', 'D', 'E', 'F♯m'] },
    { major: 'E', minor: 'C♯m', sig: '4♯', sharps: 4, vn: 'Mi trưởng', notes: [64, 68, 71], minorNotes: [61, 64, 68], family: ['E', 'F♯m', 'G♯m', 'A', 'B', 'C♯m'] },
    { major: 'B', minor: 'G♯m', sig: '5♯', sharps: 5, vn: 'Si trưởng', notes: [59, 63, 66], minorNotes: [56, 59, 63], family: ['B', 'C♯m', 'D♯m', 'E', 'F♯', 'G♯m'] },
    { major: 'F♯/G♭', minor: 'D♯m', sig: '6♯ / 6♭', sharps: 6, vn: 'Fa♯ trưởng', notes: [54, 58, 61], minorNotes: [51, 54, 58], family: ['F♯', 'G♯m', 'A♯m', 'B', 'C♯', 'D♯m'] },
    { major: 'D♭', minor: 'B♭m', sig: '5♭', sharps: -5, vn: 'Re♭ trưởng', notes: [61, 65, 68], minorNotes: [58, 61, 65], family: ['D♭', 'E♭m', 'Fm', 'G♭', 'A♭', 'B♭m'] },
    { major: 'A♭', minor: 'Fm', sig: '4♭', sharps: -4, vn: 'La♭ trưởng', notes: [56, 60, 63], minorNotes: [53, 56, 60], family: ['A♭', 'B♭m', 'Cm', 'D♭', 'E♭', 'Fm'] },
    { major: 'E♭', minor: 'Cm', sig: '3♭ (B♭, E♭, A♭)', sharps: -3, vn: 'Mi♭ trưởng', notes: [63, 67, 70], minorNotes: [60, 63, 67], family: ['E♭', 'Fm', 'Gm', 'A♭', 'B♭', 'Cm'] },
    { major: 'B♭', minor: 'Gm', sig: '2♭ (B♭, E♭)', sharps: -2, vn: 'Si♭ trưởng', notes: [58, 62, 65], minorNotes: [55, 58, 62], family: ['B♭', 'Cm', 'Dm', 'E♭', 'F', 'Gm'] },
    { major: 'F', minor: 'Dm', sig: '1♭ (B♭)', sharps: -1, vn: 'Fa trưởng', notes: [53, 57, 60], minorNotes: [50, 53, 57], family: ['F', 'Gm', 'Am', 'B♭', 'C', 'Dm'] }
  ];

  // Các nốt trên khuông nhạc Sol để minh họa trực quan SVG + Canvas
  const STAFF_NOTES = [
    { midi: 60, name: 'C4', solfege: 'Do', y: 112, ledger: true, desc: 'Nằm trên dòng kẻ phụ dưới khuông.' },
    { midi: 62, name: 'D4', solfege: 'Re', y: 104, ledger: false, desc: 'Nằm sát ngay dưới đường kẻ thứ nhất.' },
    { midi: 64, name: 'E4', solfege: 'Mi', y: 95, ledger: false, desc: 'Nằm trên đường kẻ thứ nhất.' },
    { midi: 65, name: 'F4', solfege: 'Fa', y: 87.5, ledger: false, desc: 'Nằm trong khe thứ nhất.' },
    { midi: 67, name: 'G4', solfege: 'Sol', y: 80, ledger: false, desc: 'Nằm trên đường kẻ thứ hai (dòng khóa Sol).' },
    { midi: 69, name: 'A4', solfege: 'La', y: 72.5, ledger: false, desc: 'Nằm trong khe thứ hai — chuẩn 440 Hz.' },
    { midi: 71, name: 'B4', solfege: 'Si', y: 65, ledger: false, desc: 'Nằm trên đường kẻ thứ ba (giữa khuông).' },
    { midi: 72, name: 'C5', solfege: 'Do', y: 57.5, ledger: false, desc: 'Nằm trong khe thứ ba — gấp đôi tần số C4.' }
  ];

  const state = {
    activeTab: 'flashcards',
    flashcards: [],
    dataSource: 'mock',
    topic: 'all',
    order: [],
    cursor: 0,
    flipped: false,
    mastered: new Set(),
    review: new Set(),
    circleIndex: 0,
    staffIndex: 0,
    waveTimer: null,
    wavePhase: 0,
    wavePlaying: false,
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

  function midiFreq(midi) {
    if (typeof window.midiToFrequency === 'function') return window.midiToFrequency(midi);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function loadCardProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(FLASHCARD_PROGRESS_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        state.mastered = new Set(Array.isArray(saved.mastered) ? saved.mastered : []);
        state.review = new Set(Array.isArray(saved.review) ? saved.review : []);
      }
    } catch { /* ignore */ }
  }

  function saveCardProgress() {
    try {
      localStorage.setItem(FLASHCARD_PROGRESS_KEY, JSON.stringify({
        mastered: [...state.mastered],
        review: [...state.review]
      }));
    } catch { /* ignore */ }
  }

  function loadAiFlashcards() {
    try {
      const items = JSON.parse(localStorage.getItem(AI_ITEMS_KEY) || '[]');
      if (!Array.isArray(items)) return [];
      const cards = [];
      items.forEach((item) => {
        if (!item || item.kind !== 'flashcard' || item.status === 'rejected') return;
        const payload = item.content || {};
        if (payload.front && payload.back) {
          cards.push({
            id: `ai-${item.id}`,
            topic: payload.topic || 'AI đề xuất',
            level: item.level || 'Cơ bản',
            front: payload.front,
            hint: payload.hint || 'Thẻ được tạo từ Trợ lý AI',
            back: payload.back,
            example: payload.example || '',
            demo: null,
            fromAi: true
          });
        }
      });
      return cards;
    } catch {
      return [];
    }
  }

  /**
   * Lấy dữ liệu flashcard từ tầng GET của js/api.js (Người 1) -> db.json -> mock fallback.
   */
  async function fetchFlashcards() {
    let base = null;
    let source = 'mock';

    // 1. Ưu tiên hàm GET từ js/api.js của Người 1
    try {
      const api = window.MelodEduAPI || window.API;
      if (api && typeof api.getFlashcards === 'function') {
        const res = await api.getFlashcards();
        if (Array.isArray(res) && res.length) {
          base = res;
          source = 'api';
        }
      }
    } catch { /* fallback */ }

    // 2. Thử đọc ../db.json nếu chạy qua HTTP server
    if (!base && location.protocol !== 'file:') {
      try {
        const res = await fetch('../db.json', { cache: 'no-store' });
        if (res.ok) {
          const db = await res.json();
          if (Array.isArray(db?.flashcards) && db.flashcards.length) {
            base = db.flashcards;
            source = 'db.json';
          }
        }
      } catch { /* fallback */ }
    }

    // 3. Fallback mock chuẩn
    if (!base) {
      base = DEFAULT_FLASHCARDS;
      source = 'mock';
    }

    const aiCards = loadAiFlashcards();
    state.flashcards = [...aiCards, ...base];
    state.dataSource = source;
    rebuildOrder(false);
  }

  function filteredCards() {
    if (state.topic === 'all') return state.flashcards;
    if (state.topic === 'review') return state.flashcards.filter((c) => state.review.has(c.id));
    if (state.topic === 'ai') return state.flashcards.filter((c) => c.fromAi);
    return state.flashcards.filter((c) => c.topic === state.topic);
  }

  function rebuildOrder(doShuffle) {
    const list = filteredCards();
    const indices = list.map((c) => c.id);
    if (doShuffle) {
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
    }
    state.order = indices;
    state.cursor = 0;
    state.flipped = false;
  }

  function currentCard() {
    if (!state.order.length) return null;
    const id = state.order[state.cursor];
    return state.flashcards.find((c) => c.id === id) || null;
  }

  function playDemo(demo) {
    if (!demo || typeof window.playTone !== 'function') return;
    if (demo.kind === 'chord') {
      demo.midis.forEach((m, i) => window.playTone(m, 0.95, i * 0.02, 'piano', 0.12));
    } else if (demo.kind === 'pair') {
      window.playTone(demo.midis[0], 0.55, 0, 'sine', 0.14);
      window.playTone(demo.midis[1], 0.7, 0.58, 'sine', 0.14);
    } else if (demo.kind === 'seq') {
      demo.midis.forEach((m, i) => window.playTone(m, 0.42, i * 0.34, 'sine', 0.13));
    } else if (demo.kind === 'rhythm') {
      const count = demo.beats || 4;
      for (let i = 0; i < count; i++) {
        window.playTone(i === 0 ? 84 : 79, 0.07, i * 0.5, 'sine', i === 0 ? 0.13 : 0.09);
      }
    }
  }

  function playMidiChord(midis) {
    if (typeof window.playTone !== 'function') return;
    midis.forEach((m, i) => window.playTone(m, 0.95, i * 0.018, 'piano', 0.12));
  }

  function sourceBadge() {
    if (state.dataSource === 'api') return 'Nguồn: GET js/api.js';
    if (state.dataSource === 'db.json') return 'Nguồn: db.json';
    return 'Nguồn: mock cục bộ (sẵn sàng nối js/api.js)';
  }

  function renderFlashcardsPanel() {
    const topics = ['all', ...new Set(state.flashcards.map((c) => c.topic))];
    const masteredCount = state.flashcards.filter((c) => state.mastered.has(c.id)).length;
    const reviewCount = state.flashcards.filter((c) => state.review.has(c.id)).length;
    const aiCount = state.flashcards.filter((c) => c.fromAi).length;
    const pct = state.flashcards.length ? Math.round((masteredCount / state.flashcards.length) * 100) : 0;
    const card = currentCard();

    const topicLabels = { all: `Tất cả (${state.flashcards.length})` };
    const filterButtons = topics.map((t) => {
      const label = topicLabels[t] || t;
      return `<button class="viz-filter-chip ${state.topic === t ? 'active' : ''}" type="button" data-viz-topic="${safeEscape(t)}">${safeEscape(label)}</button>`;
    }).join('')
      + (reviewCount ? `<button class="viz-filter-chip warn ${state.topic === 'review' ? 'active' : ''}" type="button" data-viz-topic="review">Cần ôn (${reviewCount})</button>` : '')
      + (aiCount ? `<button class="viz-filter-chip ai ${state.topic === 'ai' ? 'active' : ''}" type="button" data-viz-topic="ai">Từ AI (${aiCount})</button>` : '');

    const cardMarkup = card ? `
      <div class="flashcard-stage">
        <button class="flashcard-3d ${state.flipped ? 'flipped' : ''}" type="button" id="fc-card" aria-pressed="${state.flipped}" aria-label="${state.flipped ? 'Mặt sau thẻ học. Nhấn để lật lại.' : 'Mặt trước thẻ học. Nhấn để xem đáp án.'}">
          <div class="flashcard-inner">
            <div class="flashcard-face flashcard-front">
              <div class="flashcard-meta">
                <span class="viz-tag">${safeEscape(card.topic)}${card.fromAi ? ' · AI' : ''}</span>
                <span class="flashcard-level">${safeEscape(card.level || 'Cơ bản')}</span>
              </div>
              <div class="flashcard-content">
                <h3>${safeEscape(card.front)}</h3>
                ${card.hint ? `<p class="flashcard-hint">${safeIcon('info')} ${safeEscape(card.hint)}</p>` : ''}
              </div>
              <div class="flashcard-foot">
                <span>Nhấn thẻ hoặc phím Space để lật</span>
                ${state.mastered.has(card.id) ? `<span class="status-badge approved">Đã nhớ</span>` : state.review.has(card.id) ? `<span class="status-badge pending">Cần ôn</span>` : ''}
              </div>
            </div>
            <div class="flashcard-face flashcard-back">
              <div class="flashcard-meta">
                <span class="viz-tag lime">GIẢI THÍCH</span>
                <span class="flashcard-level">${state.cursor + 1} / ${state.order.length}</span>
              </div>
              <div class="flashcard-content">
                <p class="flashcard-answer">${safeEscape(card.back)}</p>
                ${card.example ? `<p class="flashcard-example">${safeEscape(card.example)}</p>` : ''}
              </div>
              <div class="flashcard-foot">
                <span>Đánh giá mức độ ghi nhớ của bạn bên dưới</span>
                ${safeIcon('refresh')}
              </div>
            </div>
          </div>
        </button>

        <div class="flashcard-controls">
          <div class="flashcard-nav">
            <button class="button button-outline" type="button" id="fc-prev" ${state.order.length <= 1 ? 'disabled' : ''}>← Trước</button>
            <span class="flashcard-counter">${state.cursor + 1} / ${state.order.length}</span>
            <button class="button button-outline" type="button" id="fc-next" ${state.order.length <= 1 ? 'disabled' : ''}>Sau →</button>
          </div>
          <div class="flashcard-rate">
            ${card.demo ? `<button class="button button-outline" type="button" id="fc-demo">${safeIcon('volume')} ${safeEscape(card.demo.label)}</button>` : ''}
            <button class="button button-ghost-dark" type="button" id="fc-review">${safeIcon('refresh')} Cần ôn lại</button>
            <button class="button button-lime" type="button" id="fc-master">${safeIcon('check')} Đã nhớ</button>
          </div>
        </div>
      </div>` : `
      <div class="viz-empty">
        <p class="teacher-empty">Không có thẻ nào trong nhóm lọc này.</p>
        <button class="button button-outline" type="button" data-viz-topic="all">Xem tất cả thẻ</button>
      </div>`;

    return `
      <div class="viz-panel-head">
        <div>
          <span class="mini-label">FLASHCARD LẬT THẺ 3D</span>
          <h3>Ghi nhớ nhanh kiến thức nhạc lý</h3>
        </div>
        <div class="viz-progress-summary">
          <span><strong>${masteredCount}/${state.flashcards.length}</strong> thẻ đã nhớ (${pct}%)</span>
          <div class="progress-track"><span data-w="${pct}"></span></div>
        </div>
      </div>
      <div class="viz-toolbar">
        <div class="viz-filters" role="group" aria-label="Lọc chủ đề thẻ">${filterButtons}</div>
        <div class="viz-toolbar-actions">
          <button class="button button-outline" type="button" id="fc-shuffle">${safeIcon('refresh')} Trộn thẻ</button>
          <button class="button button-ghost-dark" type="button" id="fc-reset-progress">Đặt lại</button>
        </div>
      </div>
      ${cardMarkup}
      <p class="viz-source-note">${safeIcon('info')} ${safeEscape(sourceBadge())} · Tiến độ đã nhớ lưu tại trình duyệt.</p>
    `;
  }

  function buildCircleSvg() {
    const cx = 190;
    const cy = 190;
    const outerR = 172;
    const midR = 118;
    const innerR = 66;
    const active = state.circleIndex;

    const polar = (r, deg) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
    };

    const arcPath = (r1, r2, a1, a2) => {
      const [x1, y1] = polar(r2, a1);
      const [x2, y2] = polar(r2, a2);
      const [x3, y3] = polar(r1, a2);
      const [x4, y4] = polar(r1, a1);
      return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r2},${r2} 0 0,1 ${x2.toFixed(1)},${y2.toFixed(1)} L${x3.toFixed(1)},${y3.toFixed(1)} A${r1},${r1} 0 0,0 ${x4.toFixed(1)},${y4.toFixed(1)} Z`;
    };

    const neighborIndices = new Set([active, (active + 1) % 12, (active + 11) % 12]);
    let slices = '';

    CIRCLE_OF_FIFTHS.forEach((item, i) => {
      const a1 = i * 30 - 15;
      const a2 = a1 + 30;
      const isSelected = i === active;
      const isNeighbor = neighborIndices.has(i) && !isSelected;
      const cls = isSelected ? 'cof-slice active' : isNeighbor ? 'cof-slice neighbor' : 'cof-slice';
      const [tx, ty] = polar((outerR + midR) / 2, i * 30);
      const [mx, my] = polar((midR + innerR) / 2, i * 30);

      slices += `
        <g class="${cls}" role="button" tabindex="0" data-cof-index="${i}" aria-label="Giọng ${item.major} (${item.vn}), thứ song song ${item.minor}">
          <path class="cof-outer" d="${arcPath(midR, outerR, a1, a2)}" />
          <path class="cof-inner" d="${arcPath(innerR, midR, a1, a2)}" />
          <text class="cof-major" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" dominant-baseline="central">${item.major}</text>
          <text class="cof-minor" x="${mx.toFixed(1)}" y="${my.toFixed(1)}" text-anchor="middle" dominant-baseline="central">${item.minor}</text>
        </g>`;
    });

    const cur = CIRCLE_OF_FIFTHS[active];
    return `
      <svg class="cof-svg" viewBox="0 0 380 380" role="img" aria-label="Sơ đồ vòng tròn bậc năm tương tác">
        ${slices}
        <circle class="cof-center-bg" cx="${cx}" cy="${cy}" r="${innerR - 4}" />
        <text class="cof-center-key" x="${cx}" y="${cy - 8}" text-anchor="middle" dominant-baseline="central">${cur.major}</text>
        <text class="cof-center-sub" x="${cx}" y="${cy + 18}" text-anchor="middle" dominant-baseline="central">${cur.sig}</text>
      </svg>`;
  }

  function buildStaffSvg(note) {
    const ledger = note.ledger ? `<line class="staff-ledger" x1="158" y1="${note.y}" x2="222" y2="${note.y}" />` : '';
    const stemUp = note.midi < 71;
    const stemX = stemUp ? 202 : 178;
    const stemY2 = stemUp ? note.y - 42 : note.y + 42;
    return `
      <svg class="viz-staff-svg" viewBox="0 0 380 148" role="img" aria-label="Nốt ${note.name} (${note.solfege}) trên khuông nhạc Sol">
        <g class="viz-staff-lines">
          <line x1="28" y1="35" x2="352" y2="35" />
          <line x1="28" y1="50" x2="352" y2="50" />
          <line x1="28" y1="65" x2="352" y2="65" />
          <line x1="28" y1="80" x2="352" y2="80" />
          <line x1="28" y1="95" x2="352" y2="95" />
        </g>
        <text class="viz-clef" x="42" y="88">𝄞</text>
        ${ledger}
        <line class="viz-note-stem" x1="${stemX}" y1="${note.y}" x2="${stemX}" y2="${stemY2}" />
        <ellipse class="viz-note-head" cx="190" cy="${note.y}" rx="12" ry="8.5" transform="rotate(-14 190 ${note.y})" />
        <text class="viz-note-badge" x="262" y="72">${note.name}</text>
        <text class="viz-note-solfege" x="262" y="92">${note.solfege} · ${midiFreq(note.midi).toFixed(1)} Hz</text>
      </svg>`;
  }

  function renderDiagramPanel() {
    const key = CIRCLE_OF_FIFTHS[state.circleIndex];
    const staffNote = STAFF_NOTES[state.staffIndex];
    const freq = midiFreq(staffNote.midi);
    const roman = ['I', 'ii', 'iii', 'IV', 'V', 'vi'];

    return `
      <div class="viz-panel-head">
        <div>
          <span class="mini-label">SƠ ĐỒ SVG &amp; CANVAS TƯƠNG TÁC</span>
          <h3>Vòng tròn bậc năm &amp; Sóng âm theo cao độ</h3>
        </div>
        <span class="viz-tag lime">SVG + Canvas + Web Audio</span>
      </div>

      <div class="viz-diagram-grid">
        <div class="viz-card">
          <div class="viz-card-head">
            <h4>Vòng tròn bậc năm</h4>
            <small>Bấm cung giọng để nghe &amp; xem hợp âm gần</small>
          </div>
          <div class="cof-wrap">${buildCircleSvg()}</div>
          <div class="cof-info">
            <div class="cof-info-top">
              <div>
                <strong>${key.major} · ${key.vn}</strong>
                <span>Thứ song song: ${key.minor} · Hóa biểu: ${key.sig}</span>
              </div>
              <div class="cof-play-group">
                <button class="button button-lime" type="button" id="cof-play-major">${safeIcon('volume')} Trưởng</button>
                <button class="button button-outline" type="button" id="cof-play-minor">${safeIcon('music')} Thứ</button>
              </div>
            </div>
            <div class="cof-family">
              <small>BẬC HỢP ÂM TRONG GIỌNG (I – IV – V là trục chính)</small>
              <div class="cof-family-chips">
                ${key.family.map((ch, idx) => `<span class="cof-chip ${idx === 0 || idx === 3 || idx === 4 ? 'primary' : ''}"><em>${roman[idx]}</em> ${ch}</span>`).join('')}
              </div>
            </div>
          </div>
        </div>

        <div class="viz-card">
          <div class="viz-card-head">
            <h4>Khuông nhạc Sol &amp; Sóng âm tần số</h4>
            <small>Chọn nốt để xem vị trí SVG và dạng sóng Canvas</small>
          </div>
          <div class="viz-note-pills" role="group" aria-label="Chọn nốt trên khuông">
            ${STAFF_NOTES.map((n, i) => `<button class="viz-note-pill ${i === state.staffIndex ? 'active' : ''}" type="button" data-staff-idx="${i}">${n.name}<small>${n.solfege}</small></button>`).join('')}
          </div>
          <div class="viz-staff-box">${buildStaffSvg(staffNote)}</div>
          <p class="viz-staff-desc">${safeEscape(staffNote.desc)}</p>
          <div class="viz-wave-box">
            <div class="viz-wave-head">
              <span>Mô phỏng sóng sin · <strong>${freq.toFixed(1)} Hz</strong> (${staffNote.name})</span>
              <button class="button button-outline" type="button" id="viz-staff-play">${safeIcon('volume')} Nghe nốt</button>
            </div>
            <canvas id="viz-sine-canvas" width="520" height="120" aria-label="Biểu đồ sóng sin của nốt ${staffNote.name}"></canvas>
          </div>
        </div>
      </div>
    `;
  }

  function drawSineCanvas() {
    const canvas = document.getElementById('viz-sine-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const note = STAFF_NOTES[state.staffIndex];
    const freq = midiFreq(note.midi);
    const w = canvas.width;
    const h = canvas.height;
    const mid = h / 2;

    ctx.clearRect(0, 0, w, h);

    // Lưới nền nhẹ
    ctx.strokeStyle = 'rgba(215, 244, 123, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 52) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(w, mid); ctx.stroke();

    // Đường sóng sin tỉ lệ với tần số (C4 ≈ 2 chu kỳ -> C5 ≈ 4 chu kỳ)
    const cycles = (freq / 261.63) * 2.4;
    ctx.beginPath();
    ctx.strokeStyle = '#d7f47b';
    ctx.lineWidth = 2.6;
    for (let x = 0; x <= w; x++) {
      const t = x / w;
      const y = mid + Math.sin(t * cycles * Math.PI * 2 + state.wavePhase) * (h * 0.34);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Sóng hài bậc 2 mờ để trực quan màu sắc âm thanh
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(134, 172, 228, 0.35)';
    ctx.lineWidth = 1.4;
    for (let x = 0; x <= w; x++) {
      const t = x / w;
      const y = mid + Math.sin(t * cycles * 2 * Math.PI * 2 + state.wavePhase * 1.4) * (h * 0.14);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function animateWave() {
    if (state.waveTimer) cancelAnimationFrame(state.waveTimer);
    let frames = 0;
    const step = () => {
      state.wavePhase += 0.18;
      drawSineCanvas();
      frames++;
      if (frames < 55 && state.activeTab === 'diagrams') {
        state.waveTimer = requestAnimationFrame(step);
      } else {
        state.waveTimer = null;
      }
    };
    state.waveTimer = requestAnimationFrame(step);
  }

  function render() {
    const root = document.getElementById('viz-app');
    if (!root) return;

    root.innerHTML = `
      <div class="viz-shell">
        <div class="viz-subtabs segmented" role="tablist" aria-label="Công cụ trực quan hóa">
          <button class="segment ${state.activeTab === 'flashcards' ? 'active' : ''}" type="button" role="tab" aria-selected="${state.activeTab === 'flashcards'}" data-viz-tab="flashcards">${safeIcon('book')} Flashcard lật thẻ</button>
          <button class="segment ${state.activeTab === 'diagrams' ? 'active' : ''}" type="button" role="tab" aria-selected="${state.activeTab === 'diagrams'}" data-viz-tab="diagrams">${safeIcon('wave')} Sơ đồ SVG &amp; Canvas</button>
        </div>
        <div class="viz-body">
          ${state.activeTab === 'flashcards' ? renderFlashcardsPanel() : renderDiagramPanel()}
        </div>
      </div>
    `;

    if (typeof window.applyProgressVars === 'function') window.applyProgressVars(root);
    else root.querySelectorAll('[data-w]').forEach((el) => el.style.setProperty('--w', `${el.dataset.w}%`));

    if (state.activeTab === 'diagrams') drawSineCanvas();
  }

  function flipCard() {
    state.flipped = !state.flipped;
    const btn = document.getElementById('fc-card');
    if (btn) {
      btn.classList.toggle('flipped', state.flipped);
      btn.setAttribute('aria-pressed', String(state.flipped));
    }
  }

  function stepCard(delta) {
    if (!state.order.length) return;
    state.cursor = (state.cursor + delta + state.order.length) % state.order.length;
    state.flipped = false;
    render();
  }

  function bindEvents() {
    if (state.bound) return;
    const root = document.getElementById('viz-app');
    if (!root) return;
    state.bound = true;

    root.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-viz-tab]');
      if (tab) {
        state.activeTab = tab.dataset.vizTab;
        render();
        return;
      }

      const topic = event.target.closest('[data-viz-topic]');
      if (topic) {
        state.topic = topic.dataset.vizTopic;
        rebuildOrder(false);
        render();
        return;
      }

      if (event.target.closest('#fc-card')) { flipCard(); return; }
      if (event.target.closest('#fc-prev')) { stepCard(-1); return; }
      if (event.target.closest('#fc-next')) { stepCard(1); return; }
      if (event.target.closest('#fc-shuffle')) { rebuildOrder(true); render(); notify('Đã trộn ngẫu nhiên bộ flashcard.'); return; }
      if (event.target.closest('#fc-reset-progress')) {
        state.mastered.clear();
        state.review.clear();
        saveCardProgress();
        if (state.topic === 'review') state.topic = 'all';
        rebuildOrder(false);
        render();
        notify('Đã đặt lại tiến độ ghi nhớ.');
        return;
      }
      if (event.target.closest('#fc-demo')) {
        const card = currentCard();
        if (card?.demo) playDemo(card.demo);
        return;
      }
      if (event.target.closest('#fc-master')) {
        const card = currentCard();
        if (!card) return;
        state.mastered.add(card.id);
        state.review.delete(card.id);
        saveCardProgress();
        notify('Đã đánh dấu "Đã nhớ"!');
        stepCard(1);
        return;
      }
      if (event.target.closest('#fc-review')) {
        const card = currentCard();
        if (!card) return;
        state.review.add(card.id);
        state.mastered.delete(card.id);
        saveCardProgress();
        notify('Đã đưa thẻ vào nhóm "Cần ôn lại".');
        stepCard(1);
        return;
      }

      const cof = event.target.closest('[data-cof-index]');
      if (cof) {
        state.circleIndex = Number(cof.dataset.cofIndex);
        render();
        playMidiChord(CIRCLE_OF_FIFTHS[state.circleIndex].notes);
        return;
      }
      if (event.target.closest('#cof-play-major')) {
        playMidiChord(CIRCLE_OF_FIFTHS[state.circleIndex].notes);
        return;
      }
      if (event.target.closest('#cof-play-minor')) {
        playMidiChord(CIRCLE_OF_FIFTHS[state.circleIndex].minorNotes);
        return;
      }

      const staffBtn = event.target.closest('[data-staff-idx]');
      if (staffBtn) {
        state.staffIndex = Number(staffBtn.dataset.staffIdx);
        render();
        const note = STAFF_NOTES[state.staffIndex];
        if (typeof window.playTone === 'function') window.playTone(note.midi, 0.75, 0, 'sine', 0.14);
        animateWave();
        return;
      }
      if (event.target.closest('#viz-staff-play')) {
        const note = STAFF_NOTES[state.staffIndex];
        if (typeof window.playTone === 'function') window.playTone(note.midi, 0.85, 0, 'sine', 0.15);
        animateWave();
      }
    });

    root.addEventListener('keydown', (event) => {
      const cof = event.target.closest('[data-cof-index]');
      if (cof && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        state.circleIndex = Number(cof.dataset.cofIndex);
        render();
        playMidiChord(CIRCLE_OF_FIFTHS[state.circleIndex].notes);
      }
    });

    // Khi AI lưu flashcard mới -> tự đồng bộ ngay vào bộ thẻ
    window.addEventListener('melodedu:ai-saved', () => {
      fetchFlashcards().then(() => {
        if (state.activeTab === 'flashcards') render();
      });
    });
  }

  async function init() {
    const root = document.getElementById('viz-app');
    if (!root) return;
    loadCardProgress();
    bindEvents();
    if (!state.loaded) {
      await fetchFlashcards();
      state.loaded = true;
    }
    render();
  }

  window.MelodEduViz = {
    init,
    render,
    switchTab(tab) {
      if (tab === 'flashcards' || tab === 'diagrams') {
        state.activeTab = tab;
        render();
      }
    },
    reloadFlashcards: async () => {
      await fetchFlashcards();
      render();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
