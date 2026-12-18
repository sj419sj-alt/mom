(() => {
  'use strict';

  const ROW_COUNT = 14;
  const DRAFT_STORAGE_KEY = 'seonjin_statement_draft_v1';
  const HISTORY_STORAGE_KEY = 'seonjin_statement_history_v1';

  // 고정 공급자 정보 (수정 불가)
  const FIXED_SUPPLIER = Object.freeze({
    regNo: '467-21-01925',
    companyName: '선진종합중기',
    ceoName: '오순자',
    addressLine1: '부산광역시 동래구 미남로',
    addressLine2: '38번길9(사직동)',
    bizType: '건 설 업',
    bizItem: '건설기계대여업',
  });

  function createEmptyRow() {
    return {
      month: '',
      day: '',
      item: '',
      spec: '',
      qty: '',
      unitPrice: '',
      supply: '',
      tax: '',
      manualSupply: false,
      manualTax: false,
    };
  }

  function getTodayParts() {
    const now = new Date();
    return {
      year: String(now.getFullYear()).slice(-2),
      month: String(now.getMonth() + 1),
      day: String(now.getDate()),
    };
  }

  function createInitialState() {
    const today = getTodayParts();
    return {
      volume: '',
      issue: '',
      copyType: '공급받는자용',
      year: today.year,
      month: today.month,
      day: today.day,
      recipient: '',
      autoVat: true,
      showStamp: true,
      rows: Array.from({ length: ROW_COUNT }, createEmptyRow),
      sumUnitNote: '',
      prevBalance: '',
      paid: '',
      receiver: '',
      // 수동 수정 오버라이드 (비어 있으면 자동 계산)
      manualTotalKorean: null,
      manualTotalNumber: null,
      manualSumSupply: null,
      manualSumTax: null,
      manualGrandTotal: null,
      manualRemaining: null,
    };
  }

  let state = loadDraft() || createInitialState();
  let currentView = 'paper'; // 'paper' | 'easy'
  let mobileFitMode = true;
  let lastGeneratedBlob = null;
  let lastGeneratedDataUrl = '';
  let lastGeneratedFileName = '선진종합중기_거래명세표.png';
  let toastTimer = null;

  // DOM 참조
  const el = {
    tabPaper: document.getElementById('tab-paper'),
    tabEasy: document.getElementById('tab-easy'),
    paperView: document.getElementById('paper-view'),
    easyView: document.getElementById('easy-view'),
    paperZoomBar: document.getElementById('paper-zoom-bar'),
    paperScaler: document.getElementById('paper-scaler'),
    btnToggleFit: document.getElementById('btn-toggle-fit'),

    btnSaveImage: document.getElementById('btn-save-image'),
    btnCopyImage: document.getElementById('btn-copy-image'),
    btnPrint: document.getElementById('btn-print'),
    btnSaveRecord: document.getElementById('btn-save-record'),
    btnOpenHistory: document.getElementById('btn-open-history'),
    btnReset: document.getElementById('btn-reset'),
    historyCount: document.getElementById('history-count'),

    toggleVat: document.getElementById('toggle-vat'),
    toggleStamp: document.getElementById('toggle-stamp'),
    selectCopyType: document.getElementById('select-copy-type'),
    displayCopyType: document.getElementById('display-copy-type'),
    redStampSvg: document.getElementById('red-stamp-svg'),

    fieldVolume: document.getElementById('field-volume'),
    fieldIssue: document.getElementById('field-issue'),
    fieldYear: document.getElementById('field-year'),
    fieldMonth: document.getElementById('field-month'),
    fieldDay: document.getElementById('field-day'),
    fieldRecipient: document.getElementById('field-recipient'),
    fieldTotalKorean: document.getElementById('field-total-korean'),
    fieldTotalNumber: document.getElementById('field-total-number'),

    itemsTbody: document.getElementById('items-tbody'),
    fieldSumQty: document.getElementById('field-sum-qty'),
    fieldSumUnit: document.getElementById('field-sum-unit'),
    fieldSumSupply: document.getElementById('field-sum-supply'),
    fieldSumTax: document.getElementById('field-sum-tax'),

    fieldPrevBalance: document.getElementById('field-prev-balance'),
    fieldGrandTotal: document.getElementById('field-grand-total'),
    fieldPaid: document.getElementById('field-paid'),
    fieldRemaining: document.getElementById('field-remaining'),
    fieldReceiver: document.getElementById('field-receiver'),

    // 간편 입력 DOM
    easyDate: document.getElementById('easy-date'),
    easyRecipient: document.getElementById('easy-recipient'),
    easyVolume: document.getElementById('easy-volume'),
    easyIssue: document.getElementById('easy-issue'),
    easyItemsList: document.getElementById('easy-items-list'),
    btnEasyAddRow: document.getElementById('btn-easy-add-row'),
    easySummarySupply: document.getElementById('easy-summary-supply'),
    easySummaryTax: document.getElementById('easy-summary-tax'),
    easySummaryTotal: document.getElementById('easy-summary-total'),
    easyPrevBalance: document.getElementById('easy-prev-balance'),
    easyPaid: document.getElementById('easy-paid'),
    easyRemaining: document.getElementById('easy-remaining'),
    easyReceiver: document.getElementById('easy-receiver'),
    btnEasyPreview: document.getElementById('btn-easy-preview'),

    // 모달 & 토스트
    imageModal: document.getElementById('image-modal'),
    generatedPreviewImg: document.getElementById('generated-preview-img'),
    btnModalDownload: document.getElementById('btn-modal-download'),
    btnModalShare: document.getElementById('btn-modal-share'),
    btnModalCopy: document.getElementById('btn-modal-copy'),

    historyModal: document.getElementById('history-modal'),
    historyList: document.getElementById('history-list'),
    toast: document.getElementById('toast'),
  };

  /* =========================================================
     숫자 파싱·포맷·한글 금액 변환 유틸
     ========================================================= */
  function parseNumber(value) {
    if (value === null || value === undefined) return NaN;
    const cleaned = String(value).replace(/,/g, '').replace(/[^\d.-]/g, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return NaN;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  }

  function formatInt(n) {
    if (!Number.isFinite(n)) return '';
    return Math.round(n).toLocaleString('ko-KR');
  }

  function formatQty(n) {
    if (!Number.isFinite(n)) return '';
    if (Number.isInteger(n)) return n.toLocaleString('ko-KR');
    return Number(n.toFixed(2)).toLocaleString('ko-KR');
  }

  function sanitizeMoneyInput(str) {
    const cleaned = String(str).replace(/[^\d-]/g, '');
    if (!cleaned || cleaned === '-') return '';
    const num = Number(cleaned);
    return Number.isFinite(num) ? formatInt(num) : '';
  }

  function numberToKorean(amount) {
    if (!Number.isFinite(amount) || amount === 0) return '';
    const isNegative = amount < 0;
    const absVal = Math.floor(Math.abs(amount));
    if (absVal === 0) return '';

    const digits = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
    const smallUnits = ['', '십', '백', '천'];
    const bigUnits = ['', '만', '억', '조', '경'];

    let num = absVal;
    let unitIndex = 0;
    let result = '';

    while (num > 0) {
      const chunk = num % 10000;
      if (chunk > 0) {
        let chunkStr = '';
        let temp = chunk;
        for (let i = 0; i < 4 && temp > 0; i++) {
          const d = temp % 10;
          if (d > 0) {
            chunkStr = digits[d] + smallUnits[i] + chunkStr;
          }
          temp = Math.floor(temp / 10);
        }
        result = chunkStr + bigUnits[unitIndex] + result;
      }
      num = Math.floor(num / 10000);
      unitIndex++;
    }

    return (isNegative ? '마이너스 ' : '') + result;
  }

  /* =========================================================
     자동 계산 로직
     ========================================================= */
  function recalculateRow(row) {
    const qty = parseNumber(row.qty);
    const unitPrice = parseNumber(row.unitPrice);

    if (!row.manualSupply) {
      if (Number.isFinite(qty) && Number.isFinite(unitPrice)) {
        row.supply = formatInt(Math.round(qty * unitPrice));
      } else if (row.qty === '' && row.unitPrice === '') {
        row.supply = '';
      }
    }

    const supplyVal = parseNumber(row.supply);
    if (!row.manualTax) {
      if (state.autoVat && Number.isFinite(supplyVal) && supplyVal !== 0) {
        row.tax = formatInt(Math.round(supplyVal * 0.1));
      } else if (!state.autoVat) {
        row.tax = '';
      } else if (!Number.isFinite(supplyVal)) {
        row.tax = '';
      }
    }
  }

  function computeTotals() {
    let sumQty = 0;
    let hasQty = false;
    let sumSupply = 0;
    let hasSupply = false;
    let sumTax = 0;
    let hasTax = false;

    for (const row of state.rows) {
      const q = parseNumber(row.qty);
      if (Number.isFinite(q)) {
        sumQty += q;
        hasQty = true;
      }
      const s = parseNumber(row.supply);
      if (Number.isFinite(s)) {
        sumSupply += s;
        hasSupply = true;
      }
      const t = parseNumber(row.tax);
      if (Number.isFinite(t)) {
        sumTax += t;
        hasTax = true;
      }
    }

    const finalSupply =
      state.manualSumSupply !== null ? parseNumber(state.manualSumSupply) : hasSupply ? sumSupply : NaN;
    const finalTax =
      state.manualSumTax !== null ? parseNumber(state.manualSumTax) : hasTax ? sumTax : NaN;

    const currentTotal =
      Number.isFinite(finalSupply) || Number.isFinite(finalTax)
        ? (Number.isFinite(finalSupply) ? finalSupply : 0) + (Number.isFinite(finalTax) ? finalTax : 0)
        : NaN;

    const prevVal = parseNumber(state.prevBalance);
    const paidVal = parseNumber(state.paid);

    const autoGrandTotal =
      Number.isFinite(currentTotal) || Number.isFinite(prevVal)
        ? (Number.isFinite(currentTotal) ? currentTotal : 0) + (Number.isFinite(prevVal) ? prevVal : 0)
        : NaN;

    const finalGrandTotal =
      state.manualGrandTotal !== null ? parseNumber(state.manualGrandTotal) : autoGrandTotal;

    const autoRemaining =
      Number.isFinite(finalGrandTotal) || Number.isFinite(paidVal)
        ? (Number.isFinite(finalGrandTotal) ? finalGrandTotal : 0) - (Number.isFinite(paidVal) ? paidVal : 0)
        : NaN;

    const finalRemaining =
      state.manualRemaining !== null ? parseNumber(state.manualRemaining) : autoRemaining;

    const displayTotalNumber =
      state.manualTotalNumber !== null
        ? state.manualTotalNumber
        : Number.isFinite(currentTotal) && currentTotal !== 0
          ? formatInt(currentTotal)
          : '';

    const numericForKorean =
      state.manualTotalNumber !== null ? parseNumber(state.manualTotalNumber) : currentTotal;

    const displayTotalKorean =
      state.manualTotalKorean !== null
        ? state.manualTotalKorean
        : Number.isFinite(numericForKorean) && numericForKorean !== 0
          ? numberToKorean(numericForKorean)
          : '';

    return {
      sumQtyStr: hasQty && sumQty !== 0 ? formatQty(sumQty) : '',
      sumSupplyStr:
        state.manualSumSupply !== null
          ? state.manualSumSupply
          : Number.isFinite(finalSupply) && finalSupply !== 0
            ? formatInt(finalSupply)
            : '',
      sumTaxStr:
        state.manualSumTax !== null
          ? state.manualSumTax
          : Number.isFinite(finalTax) && finalTax !== 0
            ? formatInt(finalTax)
            : '',
      grandTotalStr:
        state.manualGrandTotal !== null
          ? state.manualGrandTotal
          : Number.isFinite(finalGrandTotal) && finalGrandTotal !== 0
            ? formatInt(finalGrandTotal)
            : '',
      remainingStr:
        state.manualRemaining !== null
          ? state.manualRemaining
          : Number.isFinite(finalRemaining) && (Number.isFinite(paidVal) || Number.isFinite(prevVal))
            ? formatInt(finalRemaining)
            : '',
      totalNumberStr: displayTotalNumber,
      totalKoreanStr: displayTotalKorean,
      rawSupply: Number.isFinite(finalSupply) ? finalSupply : 0,
      rawTax: Number.isFinite(finalTax) ? finalTax : 0,
      rawTotal: Number.isFinite(currentTotal) ? currentTotal : 0,
    };
  }

  function clearTotalOverrides() {
    state.manualTotalKorean = null;
    state.manualTotalNumber = null;
    state.manualSumSupply = null;
    state.manualSumTax = null;
    state.manualGrandTotal = null;
    state.manualRemaining = null;
  }

  /* =========================================================
     로컬 저장소 (자동 임시저장 & 보관함)
     ========================================================= */
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // 저장 공간 제한 시 무시
    }
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rows)) return null;
      const base = createInitialState();
      const merged = { ...base, ...parsed };
      merged.rows = Array.from({ length: ROW_COUNT }, (_, i) => ({
        ...createEmptyRow(),
        ...(parsed.rows[i] || {}),
      }));
      return merged;
    } catch (_) {
      return null;
    }
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      showToast('저장 공간이 부족해 보관하지 못했습니다.');
    }
    updateHistoryBadge();
  }

  function updateHistoryBadge() {
    const list = loadHistory();
    el.historyCount.textContent = String(list.length);
  }

  /* =========================================================
     명세표 14행 DOM 생성 및 전체 동기화
     ========================================================= */
  function buildItemsTable() {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < ROW_COUNT; i++) {
      const tr = document.createElement('tr');
      tr.dataset.row = String(i);
      tr.innerHTML = `
        <td class="md-cell">
          <input type="text" class="md-input md-month" data-row="${i}" data-field="month" inputmode="numeric" maxlength="2" aria-label="${i + 1}번째 줄 월" />
          <input type="text" class="md-input md-day" data-row="${i}" data-field="day" inputmode="numeric" maxlength="2" aria-label="${i + 1}번째 줄 일" />
        </td>
        <td><input type="text" class="cell-input align-left" data-row="${i}" data-field="item" aria-label="${i + 1}번째 줄 품목" /></td>
        <td><input type="text" class="cell-input align-center" data-row="${i}" data-field="spec" aria-label="${i + 1}번째 줄 규격" /></td>
        <td><input type="text" class="cell-input align-right" data-row="${i}" data-field="qty" inputmode="decimal" aria-label="${i + 1}번째 줄 수량" /></td>
        <td><input type="text" class="cell-input align-right" data-row="${i}" data-field="unitPrice" inputmode="numeric" aria-label="${i + 1}번째 줄 단가" /></td>
        <td><input type="text" class="cell-input align-right" data-row="${i}" data-field="supply" inputmode="numeric" aria-label="${i + 1}번째 줄 공급가액" /></td>
        <td><input type="text" class="cell-input align-right" data-row="${i}" data-field="tax" inputmode="numeric" aria-label="${i + 1}번째 줄 세액" /></td>
      `;
      frag.appendChild(tr);
    }
    el.itemsTbody.innerHTML = '';
    el.itemsTbody.appendChild(frag);
  }

  function syncPaperView(skipActiveElement = false) {
    const active = skipActiveElement ? document.activeElement : null;
    const setVal = (input, val) => {
      if (input !== active && input.value !== val) {
        input.value = val;
      }
    };

    el.toggleVat.checked = state.autoVat;
    el.toggleStamp.checked = state.showStamp;
    el.selectCopyType.value = state.copyType;
    el.displayCopyType.textContent = state.copyType;
    el.redStampSvg.classList.toggle('hidden', !state.showStamp);

    setVal(el.fieldVolume, state.volume);
    setVal(el.fieldIssue, state.issue);
    setVal(el.fieldYear, state.year);
    setVal(el.fieldMonth, state.month);
    setVal(el.fieldDay, state.day);
    setVal(el.fieldRecipient, state.recipient);

    const rowInputs = el.itemsTbody.querySelectorAll('input[data-row]');
    rowInputs.forEach((input) => {
      const idx = Number(input.dataset.row);
      const field = input.dataset.field;
      const val = state.rows[idx][field] || '';
      setVal(input, val);
    });

    const totals = computeTotals();
    setVal(el.fieldTotalKorean, totals.totalKoreanStr);
    setVal(el.fieldTotalNumber, totals.totalNumberStr);
    setVal(el.fieldSumQty, totals.sumQtyStr);
    setVal(el.fieldSumUnit, state.sumUnitNote);
    setVal(el.fieldSumSupply, totals.sumSupplyStr);
    setVal(el.fieldSumTax, totals.sumTaxStr);

    setVal(el.fieldPrevBalance, state.prevBalance);
    setVal(el.fieldGrandTotal, totals.grandTotalStr);
    setVal(el.fieldPaid, state.paid);
    setVal(el.fieldRemaining, totals.remainingStr);
    setVal(el.fieldReceiver, state.receiver);
  }

  /* =========================================================
     큰 글씨 간편 입력 화면 동기화
     ========================================================= */
  function getActiveEasyRowCount() {
    let lastFilled = -1;
    for (let i = 0; i < ROW_COUNT; i++) {
      const r = state.rows[i];
      if (r.month || r.day || r.item || r.spec || r.qty || r.unitPrice || r.supply || r.tax) {
        lastFilled = i;
      }
    }
    return Math.max(1, lastFilled + 1);
  }

  let easyVisibleRows = getActiveEasyRowCount();

  function renderEasyEditor() {
    const yy = state.year ? `20${state.year.padStart(2, '0')}` : '';
    const mm = state.month ? state.month.padStart(2, '0') : '';
    const dd = state.day ? state.day.padStart(2, '0') : '';
    if (yy.length === 4 && mm.length === 2 && dd.length === 2) {
      el.easyDate.value = `${yy}-${mm}-${dd}`;
    } else {
      el.easyDate.value = '';
    }

    el.easyRecipient.value = state.recipient;
    el.easyVolume.value = state.volume;
    el.easyIssue.value = state.issue;
    el.easyPrevBalance.value = state.prevBalance;
    el.easyPaid.value = state.paid;
    el.easyReceiver.value = state.receiver;

    easyVisibleRows = Math.max(easyVisibleRows, getActiveEasyRowCount());
    easyVisibleRows = Math.min(ROW_COUNT, easyVisibleRows);

    const frag = document.createDocumentFragment();
    for (let i = 0; i < easyVisibleRows; i++) {
      const r = state.rows[i];
      const card = document.createElement('div');
      card.className = 'easy-item-card';
      card.dataset.easyRow = String(i);
      card.innerHTML = `
        <div class="easy-item-top">
          <span class="easy-item-num">품목 ${i + 1}</span>
          ${easyVisibleRows > 1 ? `<button type="button" class="btn-remove-item" data-remove-row="${i}">줄 비우기</button>` : ''}
        </div>
        <div class="easy-item-grid">
          <div class="easy-field">
            <label>월 / 일</label>
            <div class="easy-md-pair">
              <input type="text" data-easy-row="${i}" data-field="month" inputmode="numeric" maxlength="2" placeholder="월" value="${escapeAttr(r.month)}" />
              <input type="text" data-easy-row="${i}" data-field="day" inputmode="numeric" maxlength="2" placeholder="일" value="${escapeAttr(r.day)}" />
            </div>
          </div>
          <div class="easy-field">
            <label>규격</label>
            <input type="text" data-easy-row="${i}" data-field="spec" placeholder="예: 06W, 1일" value="${escapeAttr(r.spec)}" />
          </div>
          <div class="easy-field full">
            <label>품목</label>
            <input type="text" data-easy-row="${i}" data-field="item" placeholder="예: 굴삭기 장비대여" value="${escapeAttr(r.item)}" />
          </div>
          <div class="easy-field">
            <label>수량</label>
            <input type="text" data-easy-row="${i}" data-field="qty" inputmode="decimal" placeholder="예: 1" value="${escapeAttr(r.qty)}" />
          </div>
          <div class="easy-field">
            <label>단가</label>
            <input type="text" data-easy-row="${i}" data-field="unitPrice" inputmode="numeric" placeholder="예: 500,000" value="${escapeAttr(r.unitPrice)}" />
          </div>
          <div class="easy-field">
            <label>공급가액 (자동)</label>
            <input type="text" data-easy-row="${i}" data-field="supply" inputmode="numeric" placeholder="자동 계산" value="${escapeAttr(r.supply)}" />
          </div>
          <div class="easy-field">
            <label>세액 (자동)</label>
            <input type="text" data-easy-row="${i}" data-field="tax" inputmode="numeric" placeholder="부가세 10%" value="${escapeAttr(r.tax)}" />
          </div>
        </div>
      `;
      frag.appendChild(card);
    }

    el.easyItemsList.innerHTML = '';
    el.easyItemsList.appendChild(frag);
    el.btnEasyAddRow.disabled = easyVisibleRows >= ROW_COUNT;

    updateEasySummaries();
  }

  function updateEasySummaries() {
    const totals = computeTotals();
    el.easySummarySupply.textContent = `${formatInt(totals.rawSupply)}원`;
    el.easySummaryTax.textContent = `${formatInt(totals.rawTax)}원`;
    el.easySummaryTotal.textContent = `${formatInt(totals.rawTotal)}원`;
    if (document.activeElement !== el.easyRemaining) {
      el.easyRemaining.value = totals.remainingStr;
    }
  }

  function escapeAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* =========================================================
     행 데이터 수정 공통 핸들러
     ========================================================= */
  function handleRowFieldChange(rowIndex, field, rawValue, isFromEasy = false) {
    const row = state.rows[rowIndex];
    if (!row) return;

    if (field === 'supply') {
      row.supply = rawValue;
      row.manualSupply = rawValue.trim() !== '';
      if (!row.manualTax) {
        recalculateRow(row);
      }
    } else if (field === 'tax') {
      row.tax = rawValue;
      row.manualTax = rawValue.trim() !== '';
    } else if (field === 'qty' || field === 'unitPrice') {
      row[field] = rawValue;
      row.manualSupply = false;
      row.manualTax = false;
      recalculateRow(row);
    } else {
      row[field] = rawValue;
    }

    clearTotalOverrides();
    saveDraft();
    syncPaperView(true);

    if (isFromEasy) {
      // 같은 간편 카드 안의 공급가액/세액 값만 즉시 갱신
      const card = el.easyItemsList.querySelector(`[data-easy-row="${rowIndex}"]`);
      if (card) {
        const supInput = card.querySelector('input[data-field="supply"]');
        const taxInput = card.querySelector('input[data-field="tax"]');
        if (supInput && document.activeElement !== supInput) supInput.value = row.supply;
        if (taxInput && document.activeElement !== taxInput) taxInput.value = row.tax;
      }
      updateEasySummaries();
    }
  }

  function handleRowFieldBlur(rowIndex, field, inputEl) {
    const row = state.rows[rowIndex];
    if (!row) return;

    if (field === 'unitPrice' || field === 'supply' || field === 'tax') {
      const formatted = sanitizeMoneyInput(row[field]);
      row[field] = formatted;
      if (inputEl) inputEl.value = formatted;
      if (field === 'unitPrice') {
        recalculateRow(row);
      }
      saveDraft();
      syncPaperView(false);
      if (currentView === 'easy') {
        renderEasyEditor();
      }
    }
  }

  /* =========================================================
     모바일 용지 스케일링 (한눈에 보기 <-> 크게 보기)
     ========================================================= */
  function updateMobilePaperScale() {
    const stageWidth = el.paperView.clientWidth;
    const sheetWidth = 794;

    if (window.innerWidth > 820 || !mobileFitMode || stageWidth >= sheetWidth) {
      el.paperScaler.style.transform = '';
      el.paperScaler.style.height = '';
      el.btnToggleFit.textContent = '한눈에 보기';
      return;
    }

    const scale = Math.max(0.38, (stageWidth - 4) / sheetWidth);
    el.paperScaler.style.transform = `scale(${scale})`;
    const sheetHeight = document.getElementById('statement-sheet').offsetHeight;
    el.paperScaler.style.height = `${Math.ceil(sheetHeight * scale)}px`;
    el.btnToggleFit.textContent = '크게 보기';
  }

  /* =========================================================
     고화질 PNG 렌더링 (HTML5 Canvas 2D, A4 1654×2339px)
     - 모바일·아이폰·안드로이드·PC 어디서나 글자 잘림 없이 선명하게 출력
     ========================================================= */
  async function renderStatementToCanvas() {
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch (_) {}
    }

    const W = 1654;
    const H = 2339;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 순백 배경
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const FONT_SANS = '"Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    const FONT_SERIF = '"Noto Serif KR", "Batang", serif';

    const M_L = 86;
    const M_R = 86;
    const M_T = 76;
    const contentW = W - M_L - M_R; // 1482
    const X0 = M_L;
    const X1 = M_L + contentW;

    const line = (x1, y1, x2, y2, width = 2, color = '#111111') => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    const drawTextFit = (text, x, y, maxW, fontSize, weight = '600', align = 'center', color = '#111111', family = FONT_SANS) => {
      if (!text) return;
      let size = fontSize;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.font = `${weight} ${size}px ${family}`;
      while (maxW > 10 && ctx.measureText(text).width > maxW && size > 14) {
        size -= 1.5;
        ctx.font = `${weight} ${size}px ${family}`;
      }
      ctx.fillText(text, x, y);
    };

    const totals = computeTotals();
    let y = M_T;

    // -----------------------------------------
    // 1. 최상단 헤더 (권 / 호 / 거래명세표)
    // -----------------------------------------
    const topH = 104;
    const bookGroupW = Math.round(contentW * 0.34);
    const bookHalfW = Math.round(bookGroupW / 2);

    line(X0 + bookHalfW, y, X0 + bookHalfW, y + topH, 2);
    line(X0 + bookGroupW, y, X0 + bookGroupW, y + topH, 2.2);

    drawTextFit('권', X0 + bookHalfW - 22, y + topH / 2, 40, 32, '600', 'right');
    drawTextFit(state.volume, X0 + bookHalfW - 58, y + topH / 2, bookHalfW - 72, 30, '700', 'right');

    drawTextFit('호', X0 + bookGroupW - 22, y + topH / 2, 40, 32, '600', 'right');
    drawTextFit(state.issue, X0 + bookGroupW - 58, y + topH / 2, bookHalfW - 72, 30, '700', 'right');

    const titleAreaX = X0 + bookGroupW;
    const titleAreaW = contentW - bookGroupW;
    drawTextFit('거 래 명 세 표', titleAreaX + titleAreaW * 0.38, y + topH / 2, titleAreaW * 0.62, 54, '800', 'center');
    drawTextFit(`(${state.copyType})`, titleAreaX + titleAreaW * 0.81, y + topH / 2 + 5, titleAreaW * 0.36, 31, '600', 'center');

    y += topH;
    line(X0, y, X1, y, 3.6);

    // -----------------------------------------
    // 2. 상단 정보 (좌: 날짜/귀하, 우: 공급자 고정)
    // -----------------------------------------
    const leftW = Math.round(contentW * 0.425);
    const rightX = X0 + leftW;
    const rightW = contentW - leftW;

    const r1H = 82; // 등록번호 / 날짜
    const r2H = 86; // 상호·성명
    const r3H = 106; // 사업장소재지
    const r4H = 90; // 업태·종목 / 아래와 같이 계산합니다
    const metaH = r1H + r2H + r3H + r4H;

    // 좌/우 중앙 수직선
    line(rightX, y, rightX, y + metaH, 3.6);

    // 좌측 영역
    line(X0, y + r1H, rightX, y + r1H, 2);
    line(X0, y + r1H + r2H + r3H, rightX, y + r1H + r2H + r3H, 2);

    // 날짜
    const dateMidY = y + r1H / 2;
    const yr = state.year ? state.year : '  ';
    const mo = state.month ? state.month : '  ';
    const da = state.day ? state.day : '  ';
    drawTextFit(`20 ${yr} 년   ${mo} 월   ${da} 일`, X0 + leftW / 2, dateMidY, leftW - 32, 34, '700', 'center');

    // 귀하
    const recMidY = y + r1H + (r2H + r3H) / 2;
    drawTextFit('귀하', rightX - 36, recMidY, 130, 52, '800', 'right');
    drawTextFit(state.recipient, X0 + (leftW - 155) / 2, recMidY, leftW - 175, 44, '700', 'center');

    // 아래와 같이 계산합니다
    drawTextFit('아래와 같이 계산합니다.', X0 + leftW / 2, y + r1H + r2H + r3H + r4H / 2, leftW - 30, 35, '700', 'center');

    // 우측 공급자 고정 블록
    const supLabelW = 156;
    const supSubLabelW = 60;
    const supSubValW = 278;
    const supMidValW = rightW - supLabelW - supSubLabelW - supSubValW;
    const supValX = rightX + supLabelW;
    const supSubLabelX = supValX + supMidValW;
    const supSubValX = supSubLabelX + supSubLabelW;

    line(supValX, y, supValX, y + metaH, 2);
    line(rightX, y + r1H, X1, y + r1H, 2);
    line(rightX, y + r1H + r2H, X1, y + r1H + r2H, 2);
    line(rightX, y + r1H + r2H + r3H, X1, y + r1H + r2H + r3H, 2);

    // 성명 / 종목 보조 수직선
    line(supSubLabelX, y + r1H, supSubLabelX, y + r1H + r2H, 2);
    line(supSubValX, y + r1H, supSubValX, y + r1H + r2H, 2);
    line(supSubLabelX, y + r1H + r2H + r3H, supSubLabelX, y + metaH, 2);
    line(supSubValX, y + r1H + r2H + r3H, supSubValX, y + metaH, 2);

    const STAMP_INK = '#131c31';

    // Row 1: 등록번호
    drawTextFit('등 록', rightX + supLabelW / 2, y + r1H * 0.33, supLabelW - 16, 29, '700');
    drawTextFit('번 호', rightX + supLabelW / 2, y + r1H * 0.70, supLabelW - 16, 29, '700');
    drawTextFit(FIXED_SUPPLIER.regNo, supValX + (rightW - supLabelW) / 2, y + r1H / 2, rightW - supLabelW - 30, 48, '800', 'center', STAMP_INK);

    // Row 2: 상호 / 성명
    const r2Y = y + r1H;
    drawTextFit('상 호', rightX + supLabelW / 2, r2Y + r2H / 2, supLabelW - 16, 32, '700');
    drawTextFit(FIXED_SUPPLIER.companyName, supValX + supMidValW / 2, r2Y + r2H / 2, supMidValW - 16, 40, '800', 'center', STAMP_INK);
    drawTextFit('성', supSubLabelX + supSubLabelW / 2, r2Y + r2H * 0.33, supSubLabelW - 8, 27, '700');
    drawTextFit('명', supSubLabelX + supSubLabelW / 2, r2Y + r2H * 0.70, supSubLabelW - 8, 27, '700');
    drawTextFit(FIXED_SUPPLIER.ceoName, supSubValX + (supSubValW - 60) / 2, r2Y + r2H / 2, supSubValW - 70, 38, '800', 'center', STAMP_INK);

    // (인) 원형 기호
    const sealCenterX = X1 - 32;
    const sealCenterY = r2Y + r2H / 2;
    ctx.beginPath();
    ctx.arc(sealCenterX, sealCenterY, 20, 0, Math.PI * 2);
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    drawTextFit('인', sealCenterX, sealCenterY + 1, 30, 22, '700', 'center', '#222222');

    // Row 3: 사업장 소재지
    const r3Y = r2Y + r2H;
    drawTextFit('사업장', rightX + supLabelW / 2, r3Y + r3H * 0.35, supLabelW - 14, 29, '700');
    drawTextFit('소재지', rightX + supLabelW / 2, r3Y + r3H * 0.69, supLabelW - 14, 29, '700');
    drawTextFit(FIXED_SUPPLIER.addressLine1, supValX + (rightW - supLabelW) / 2, r3Y + r3H * 0.35, rightW - supLabelW - 24, 33, '800', 'center', STAMP_INK);
    drawTextFit(FIXED_SUPPLIER.addressLine2, supValX + (rightW - supLabelW) / 2, r3Y + r3H * 0.69, rightW - supLabelW - 24, 33, '800', 'center', STAMP_INK);

    // Row 4: 업태 / 종목
    const r4Y = r3Y + r3H;
    drawTextFit('업 태', rightX + supLabelW / 2, r4Y + r4H / 2, supLabelW - 16, 32, '700');
    drawTextFit(FIXED_SUPPLIER.bizType, supValX + supMidValW / 2, r4Y + r4H / 2, supMidValW - 16, 35, '800', 'center', STAMP_INK);
    drawTextFit('종', supSubLabelX + supSubLabelW / 2, r4Y + r4H * 0.33, supSubLabelW - 8, 27, '700');
    drawTextFit('목', supSubLabelX + supSubLabelW / 2, r4Y + r4H * 0.70, supSubLabelW - 8, 27, '700');
    drawTextFit(FIXED_SUPPLIER.bizItem, supSubValX + supSubValW / 2, r4Y + r4H / 2, supSubValW - 12, 31, '800', 'center', STAMP_INK);

    // 붉은 도장 그리기 (성명 우측 (인) 위에 겹치도록)
    if (state.showStamp) {
      drawRedSealOnCanvas(ctx, X1 - 6, r2Y + r2H / 2, 62, FONT_SERIF);
    }

    y += metaH;
    line(X0, y, X1, y, 4.4);

    // -----------------------------------------
    // 3. 합계 금액 바
    // -----------------------------------------
    const totalBarH = 112;
    const totalLabelW = 132;
    drawTextFit('합계', X0 + totalLabelW / 2, y + totalBarH * 0.34, totalLabelW - 10, 36, '800');
    drawTextFit('금액', X0 + totalLabelW / 2, y + totalBarH * 0.70, totalLabelW - 10, 36, '800');

    const wonAnchorX = X0 + contentW * 0.59;
    const barMidY = y + totalBarH / 2;
    drawTextFit(totals.totalKoreanStr, wonAnchorX - 18, barMidY, wonAnchorX - (X0 + totalLabelW) - 34, 40, '700', 'right');
    drawTextFit('원정( ₩', wonAnchorX, barMidY, 170, 42, '800', 'left');
    drawTextFit(totals.totalNumberStr, X1 - 56, barMidY, X1 - (wonAnchorX + 150) - 56, 44, '800', 'right');
    drawTextFit(')', X1 - 24, barMidY, 30, 44, '700', 'right');

    y += totalBarH;
    line(X0, y, X1, y, 4.4);

    // -----------------------------------------
    // 4. 품목 내역 테이블 (7열 × 14행 + 계)
    // -----------------------------------------
    const colRatios = [0.068, 0.312, 0.112, 0.098, 0.115, 0.175, 0.12];
    const colXs = [X0];
    let accX = X0;
    for (let i = 0; i < colRatios.length; i++) {
      accX = i === colRatios.length - 1 ? X1 : Math.round(accX + contentW * colRatios[i]);
      colXs.push(accX);
    }

    const thH = 74;
    const rowH = 74;
    const subH = 78;
    const tableStartY = y;

    const headers = ['월일', '품       목', '규 격', '수 량', '단 가', '공급가액', '세 액'];
    for (let c = 0; c < headers.length; c++) {
      const cx = (colXs[c] + colXs[c + 1]) / 2;
      drawTextFit(headers[c], cx, y + thH / 2, colXs[c + 1] - colXs[c] - 12, 33, '700');
    }

    y += thH;
    line(X0, y, X1, y, 3.2);

    for (let r = 0; r < ROW_COUNT; r++) {
      const rowData = state.rows[r];
      const ry0 = y;
      const ryMid = y + rowH / 2;

      // 월/일 대각선 사선 (좌하 → 우상)
      line(colXs[0], ry0 + rowH, colXs[1], ry0, 2);
      if (rowData.month) {
        drawTextFit(rowData.month, colXs[0] + (colXs[1] - colXs[0]) * 0.28, ry0 + rowH * 0.28, 44, 24, '600', 'center');
      }
      if (rowData.day) {
        drawTextFit(rowData.day, colXs[0] + (colXs[1] - colXs[0]) * 0.72, ry0 + rowH * 0.74, 44, 24, '600', 'center');
      }

      // 품목 (좌측 정렬)
      drawTextFit(rowData.item, colXs[1] + 16, ryMid, colXs[2] - colXs[1] - 30, 31, '500', 'left');
      // 규격 (가운데 정렬)
      drawTextFit(rowData.spec, (colXs[2] + colXs[3]) / 2, ryMid, colXs[3] - colXs[2] - 16, 30, '500', 'center');
      // 수량 (우측 정렬)
      drawTextFit(rowData.qty, colXs[4] - 14, ryMid, colXs[4] - colXs[3] - 24, 30, '500', 'right');
      // 단가 (우측 정렬)
      drawTextFit(rowData.unitPrice, colXs[5] - 14, ryMid, colXs[5] - colXs[4] - 24, 30, '500', 'right');
      // 공급가액 (우측 정렬)
      drawTextFit(rowData.supply, colXs[6] - 14, ryMid, colXs[6] - colXs[5] - 24, 31, '600', 'right');
      // 세액 (우측 정렬)
      drawTextFit(rowData.tax, colXs[7] - 14, ryMid, colXs[7] - colXs[6] - 24, 30, '500', 'right');

      y += rowH;
      line(X0, y, X1, y, r === ROW_COUNT - 1 ? 3 : 1.8);
    }

    // 테이블 세로선 (열 1~2는 계 행 위까지, 열 3~6은 계 행 끝까지)
    const tableBodyEndY = y;
    const subtotalEndY = y + subH;
    line(colXs[1], tableStartY, colXs[1], tableBodyEndY, 2);
    line(colXs[2], tableStartY, colXs[2], tableBodyEndY, 2);
    for (let c = 3; c < colXs.length - 1; c++) {
      line(colXs[c], tableStartY, colXs[c], subtotalEndY, 2);
    }

    // 계 행
    const subMidY = y + subH / 2;
    drawTextFit('계', (colXs[0] + colXs[3]) / 2, subMidY, 120, 36, '800', 'center');
    drawTextFit(totals.sumQtyStr, colXs[4] - 14, subMidY, colXs[4] - colXs[3] - 24, 31, '700', 'right');
    drawTextFit(state.sumUnitNote, colXs[5] - 14, subMidY, colXs[5] - colXs[4] - 24, 30, '600', 'right');
    drawTextFit(totals.sumSupplyStr, colXs[6] - 14, subMidY, colXs[6] - colXs[5] - 24, 32, '700', 'right');
    drawTextFit(totals.sumTaxStr, colXs[7] - 14, subMidY, colXs[7] - colXs[6] - 24, 31, '700', 'right');

    y = subtotalEndY;
    line(X0, y, X1, y, 3.2);

    // -----------------------------------------
    // 5. 하단 정산 영역 (2행)
    // -----------------------------------------
    const ftH1 = 80;
    const ftH2 = 82;

    // 1행: 전잔금 | 값 | 합계 | 값
    const f1x1 = X0 + Math.round(contentW * 0.155);
    const f1x2 = f1x1 + Math.round(contentW * 0.325);
    const f1x3 = f1x2 + Math.round(contentW * 0.17);

    line(f1x1, y, f1x1, y + ftH1, 2);
    line(f1x2, y, f1x2, y + ftH1, 2);
    line(f1x3, y, f1x3, y + ftH1, 2);

    const ft1MidY = y + ftH1 / 2;
    drawTextFit('전 잔 금', (X0 + f1x1) / 2, ft1MidY, f1x1 - X0 - 16, 33, '700');
    drawTextFit(state.prevBalance, f1x2 - 18, ft1MidY, f1x2 - f1x1 - 30, 32, '600', 'right');
    drawTextFit('합   계', (f1x2 + f1x3) / 2, ft1MidY, f1x3 - f1x2 - 16, 33, '700');
    drawTextFit(totals.grandTotalStr, X1 - 18, ft1MidY, X1 - f1x3 - 30, 34, '700', 'right');

    y += ftH1;
    line(X0, y, X1, y, 2.8);

    // 2행: 입금 | 값 | 잔금 | 값 | 인수자 | 값(인)
    const f2x1 = X0 + Math.round(contentW * 0.105);
    const f2x2 = f2x1 + Math.round(contentW * 0.23);
    const f2x3 = f2x2 + Math.round(contentW * 0.105);
    const f2x4 = f2x3 + Math.round(contentW * 0.235);
    const f2x5 = f2x4 + Math.round(contentW * 0.105);

    [f2x1, f2x2, f2x3, f2x4, f2x5].forEach((fx) => line(fx, y, fx, y + ftH2, 2));

    const ft2MidY = y + ftH2 / 2;
    drawTextFit('입 금', (X0 + f2x1) / 2, ft2MidY, f2x1 - X0 - 12, 33, '700');
    drawTextFit(state.paid, f2x2 - 16, ft2MidY, f2x2 - f2x1 - 28, 32, '600', 'right');
    drawTextFit('잔 금', (f2x2 + f2x3) / 2, ft2MidY, f2x3 - f2x2 - 12, 33, '700');
    drawTextFit(totals.remainingStr, f2x4 - 16, ft2MidY, f2x4 - f2x3 - 28, 32, '700', 'right');
    drawTextFit('인수자', (f2x4 + f2x5) / 2, ft2MidY, f2x5 - f2x4 - 10, 32, '700');
    drawTextFit(state.receiver, f2x5 + (X1 - f2x5 - 66) / 2, ft2MidY, X1 - f2x5 - 76, 32, '600', 'center');

    // 인수자 (인)
    const recSealX = X1 - 36;
    ctx.beginPath();
    ctx.arc(recSealX, ft2MidY, 21, 0, Math.PI * 2);
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    drawTextFit('인', recSealX, ft2MidY + 1, 30, 23, '700', 'center', '#222222');

    const bottomY = y + ftH2;

    // 전체 외곽 굵은 테두리
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 4.2;
    ctx.strokeRect(X0, M_T, contentW, bottomY - M_T);

    return canvas;
  }

  function drawRedSealOnCanvas(ctx, cx, cy, radius, fontFamily) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.07);
    ctx.globalAlpha = 0.86;
    ctx.strokeStyle = '#c82829';
    ctx.fillStyle = '#c82829';

    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = `900 ${Math.round(radius * 0.56)}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const dx = radius * 0.31;
    const dy = radius * 0.32;
    ctx.fillText('오', dx, -dy + 2);
    ctx.fillText('순', dx, dy + 2);
    ctx.fillText('자', -dx, -dy + 2);
    ctx.fillText('인', -dx, dy + 2);
    ctx.restore();
  }

  function buildFileName() {
    const yy = state.year ? `20${state.year.padStart(2, '0')}` : '';
    const mm = state.month ? state.month.padStart(2, '0') : '';
    const dd = state.day ? state.day.padStart(2, '0') : '';
    const datePart = yy && mm && dd ? `${yy}${mm}${dd}` : '날짜미지정';
    const recClean = (state.recipient || '').trim().replace(/[\\/:*?"<>|\s]+/g, '_');
    return `선진종합중기_거래명세표_${datePart}${recClean ? '_' + recClean : ''}.png`;
  }

  async function generateStatementImage() {
    const canvas = await renderStatementToCanvas();
    lastGeneratedFileName = buildFileName();
    lastGeneratedDataUrl = canvas.toDataURL('image/png');
    lastGeneratedBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return {
      blob: lastGeneratedBlob,
      dataUrl: lastGeneratedDataUrl,
      fileName: lastGeneratedFileName,
    };
  }

  function triggerDownload(dataUrl, fileName) {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function openGallerySaveModal() {
    showToast('명세표 이미지를 만드는 중입니다...');
    try {
      const { blob, dataUrl, fileName } = await generateStatementImage();
      el.generatedPreviewImg.src = dataUrl;

      // 모바일 Web Share API 파일 공유 지원 여부 확인
      let canNativeShare = false;
      if (blob && navigator.share && navigator.canShare) {
        try {
          const testFile = new File([blob], fileName, { type: 'image/png' });
          canNativeShare = navigator.canShare({ files: [testFile] });
        } catch (_) {
          canNativeShare = false;
        }
      }
      el.btnModalShare.classList.toggle('hidden', !canNativeShare);
      el.imageModal.classList.remove('hidden');
      hideToast();
    } catch (err) {
      console.error(err);
      showToast('이미지 생성 중 오류가 발생했습니다.');
    }
  }

  async function copyStatementImageToClipboard() {
    showToast('명세표 이미지를 복사하는 중입니다...');
    try {
      const { blob } = await generateStatementImage();
      if (blob && navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        showToast('명세표 이미지가 복사되었습니다! 카톡이나 문서에 붙여넣기 하세요.');
        return;
      }
      // 모바일 일부 브라우저(클립보드 이미지 미지원)에서는 미리보기 저장 창으로 안내
      await openGallerySaveModal();
      showToast('이 브라우저에서는 아래 [공유] 또는 그림을 꾹 눌러 복사·저장하세요.');
    } catch (err) {
      console.warn('Clipboard copy fallback:', err);
      await openGallerySaveModal();
      showToast('아래 버튼이나 그림을 꾹 눌러 저장·공유해 주세요.');
    }
  }

  async function shareGeneratedImage() {
    if (!lastGeneratedBlob) return;
    try {
      const file = new File([lastGeneratedBlob], lastGeneratedFileName, { type: 'image/png' });
      await navigator.share({
        title: '선진종합중기 거래명세표',
        text: `${state.recipient ? state.recipient + ' ' : ''}선진종합중기 거래명세표입니다.`,
        files: [file],
      });
      showToast('공유 창을 열었습니다.');
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        showToast('공유 기능을 사용할 수 없어 파일 저장으로 안내합니다.');
        triggerDownload(lastGeneratedDataUrl, lastGeneratedFileName);
      }
    }
  }

  /* =========================================================
     프린터 인쇄
     ========================================================= */
  function printStatement() {
    const wasEasy = currentView === 'easy';
    if (wasEasy) {
      switchView('paper');
    }

    // 인쇄 직전 모바일 축소 해제
    const prevTransform = el.paperScaler.style.transform;
    const prevHeight = el.paperScaler.style.height;
    el.paperScaler.style.transform = '';
    el.paperScaler.style.height = '';

    const restore = () => {
      el.paperScaler.style.transform = prevTransform;
      el.paperScaler.style.height = prevHeight;
      if (wasEasy) {
        switchView('easy');
      } else {
        updateMobilePaperScale();
      }
      window.removeEventListener('afterprint', restore);
    };

    window.addEventListener('afterprint', restore);
    window.print();
    // 일부 브라우저에서 afterprint 미발생 대비
    setTimeout(restore, 1000);
  }

  /* =========================================================
     보관함 저장 / 불러오기 / 삭제
     ========================================================= */
  function saveCurrentToHistory() {
    const totals = computeTotals();
    const list = loadHistory();
    const record = {
      id: Date.now(),
      savedAt: new Date().toLocaleString('ko-KR', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
      title: state.recipient.trim() || '거래처 미입력',
      dateLabel: `20${state.year || '__'}.${state.month || '__'}.${state.day || '__'}`,
      totalLabel: totals.totalNumberStr ? `₩ ${totals.totalNumberStr}` : '금액 없음',
      snapshot: JSON.parse(JSON.stringify(state)),
    };
    list.unshift(record);
    if (list.length > 40) list.length = 40;
    saveHistory(list);
    showToast(`"${record.title}" 명세표를 보관함에 저장했습니다.`);
  }

  function renderHistoryList() {
    const list = loadHistory();
    if (list.length === 0) {
      el.historyList.innerHTML = '<div class="history-empty">아직 보관된 거래명세표가 없습니다.<br />상단의 <b>[💾 기록 보관]</b> 버튼을 눌러 저장해 두세요.</div>';
      return;
    }

    el.historyList.innerHTML = list
      .map(
        (item) => `
      <div class="history-item">
        <div class="history-meta">
          <div class="history-title">${escapeAttr(item.title)} 귀하</div>
          <div class="history-sub">${escapeAttr(item.dateLabel)} · ${escapeAttr(item.totalLabel)} (저장: ${escapeAttr(item.savedAt)})</div>
        </div>
        <div class="history-btns">
          <button type="button" class="btn btn-secondary btn-sm" data-load-history="${item.id}">불러오기</button>
          <button type="button" class="btn btn-danger-ghost btn-sm" data-delete-history="${item.id}">삭제</button>
        </div>
      </div>`
      )
      .join('');
  }

  /* =========================================================
     화면 전환 & 토스트
     ========================================================= */
  function switchView(mode) {
    currentView = mode;
    const isPaper = mode === 'paper';
    el.tabPaper.classList.toggle('active', isPaper);
    el.tabPaper.setAttribute('aria-selected', String(isPaper));
    el.tabEasy.classList.toggle('active', !isPaper);
    el.tabEasy.setAttribute('aria-selected', String(!isPaper));

    el.paperView.classList.toggle('hidden', !isPaper);
    el.paperZoomBar.classList.toggle('hidden', !isPaper);
    el.easyView.classList.toggle('hidden', isPaper);

    if (isPaper) {
      syncPaperView(false);
      requestAnimationFrame(updateMobilePaperScale);
    } else {
      renderEasyEditor();
    }
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 3200);
  }

  function hideToast() {
    el.toast.classList.remove('show');
  }

  /* =========================================================
     이벤트 바인딩
     ========================================================= */
  function bindEvents() {
    // 주요 실행 버튼
    el.btnSaveImage.addEventListener('click', openGallerySaveModal);
    el.btnCopyImage.addEventListener('click', copyStatementImageToClipboard);
    el.btnPrint.addEventListener('click', printStatement);

    // 모달 버튼
    el.btnModalDownload.addEventListener('click', () => {
      if (!lastGeneratedDataUrl) return;
      triggerDownload(lastGeneratedDataUrl, lastGeneratedFileName);
      showToast('사진 파일이 다운로드되었습니다! 갤러리를 확인해 보세요.');
    });
    el.btnModalShare.addEventListener('click', shareGeneratedImage);
    el.btnModalCopy.addEventListener('click', copyStatementImageToClipboard);

    // 모달 닫기
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-close');
        document.getElementById(targetId).classList.add('hidden');
      });
    });

    [el.imageModal, el.historyModal].forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // 보관함
    el.btnSaveRecord.addEventListener('click', saveCurrentToHistory);
    el.btnOpenHistory.addEventListener('click', () => {
      renderHistoryList();
      el.historyModal.classList.remove('hidden');
    });

    el.historyList.addEventListener('click', (e) => {
      const loadBtn = e.target.closest('[data-load-history]');
      if (loadBtn) {
        const id = Number(loadBtn.dataset.loadHistory);
        const found = loadHistory().find((x) => x.id === id);
        if (found && found.snapshot) {
          state = {
            ...createInitialState(),
            ...found.snapshot,
            rows: Array.from({ length: ROW_COUNT }, (_, i) => ({
              ...createEmptyRow(),
              ...(found.snapshot.rows[i] || {}),
            })),
          };
          easyVisibleRows = getActiveEasyRowCount();
          saveDraft();
          syncPaperView(false);
          if (currentView === 'easy') renderEasyEditor();
          el.historyModal.classList.add('hidden');
          showToast(`"${found.title}" 명세표를 불러왔습니다.`);
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-history]');
      if (delBtn) {
        const id = Number(delBtn.dataset.deleteHistory);
        const next = loadHistory().filter((x) => x.id !== id);
        saveHistory(next);
        renderHistoryList();
        showToast('보관 기록을 삭제했습니다.');
      }
    });

    // 새로 쓰기
    el.btnReset.addEventListener('click', () => {
      const ok = window.confirm('입력한 내용을 모두 비우고 새 거래명세표를 작성할까요?\n(선진종합중기 고정 정보는 그대로 유지됩니다)');
      if (!ok) return;
      const keepVat = state.autoVat;
      const keepStamp = state.showStamp;
      const keepCopyType = state.copyType;
      state = createInitialState();
      state.autoVat = keepVat;
      state.showStamp = keepStamp;
      state.copyType = keepCopyType;
      easyVisibleRows = 1;
      saveDraft();
      syncPaperView(false);
      if (currentView === 'easy') renderEasyEditor();
      showToast('새 거래명세표로 초기화했습니다.');
    });

    // 설정 토글
    el.toggleVat.addEventListener('change', () => {
      state.autoVat = el.toggleVat.checked;
      state.rows.forEach((row) => {
        row.manualTax = false;
        recalculateRow(row);
      });
      clearTotalOverrides();
      saveDraft();
      syncPaperView(false);
      if (currentView === 'easy') renderEasyEditor();
      showToast(state.autoVat ? '부가세 10% 자동 계산을 켰습니다.' : '부가세 자동 계산을 껐습니다.');
    });

    el.toggleStamp.addEventListener('change', () => {
      state.showStamp = el.toggleStamp.checked;
      saveDraft();
      syncPaperView(false);
    });

    el.selectCopyType.addEventListener('change', () => {
      state.copyType = el.selectCopyType.value;
      saveDraft();
      syncPaperView(false);
    });

    // 화면 전환
    el.tabPaper.addEventListener('click', () => switchView('paper'));
    el.tabEasy.addEventListener('click', () => switchView('easy'));
    el.btnEasyPreview.addEventListener('click', () => {
      switchView('paper');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // 모바일 한눈에 보기 / 크게 보기
    el.btnToggleFit.addEventListener('click', () => {
      mobileFitMode = !mobileFitMode;
      updateMobilePaperScale();
    });
    window.addEventListener('resize', updateMobilePaperScale);

    // 상단 기본 필드 이벤트 (명세표 직접 수정)
    const bindSimple = (input, key) => {
      input.addEventListener('input', () => {
        state[key] = input.value;
        saveDraft();
      });
    };
    bindSimple(el.fieldVolume, 'volume');
    bindSimple(el.fieldIssue, 'issue');
    bindSimple(el.fieldYear, 'year');
    bindSimple(el.fieldMonth, 'month');
    bindSimple(el.fieldDay, 'day');
    bindSimple(el.fieldRecipient, 'recipient');
    bindSimple(el.fieldSumUnit, 'sumUnitNote');
    bindSimple(el.fieldReceiver, 'receiver');

    // 합계금액 수동 수정 허용
    el.fieldTotalKorean.addEventListener('input', () => {
      state.manualTotalKorean = el.fieldTotalKorean.value;
      saveDraft();
    });
    el.fieldTotalNumber.addEventListener('input', () => {
      state.manualTotalNumber = el.fieldTotalNumber.value;
      const num = parseNumber(el.fieldTotalNumber.value);
      if (Number.isFinite(num)) {
        state.manualTotalKorean = numberToKorean(num);
        el.fieldTotalKorean.value = state.manualTotalKorean;
      }
      saveDraft();
    });
    el.fieldTotalNumber.addEventListener('blur', () => {
      if (state.manualTotalNumber !== null) {
        const formatted = sanitizeMoneyInput(state.manualTotalNumber);
        state.manualTotalNumber = formatted === '' ? null : formatted;
        if (formatted === '') state.manualTotalKorean = null;
        saveDraft();
        syncPaperView(false);
      }
    });

    // 계 / 정산 수동 수정 및 자동 연동
    el.fieldSumSupply.addEventListener('input', () => {
      state.manualSumSupply = el.fieldSumSupply.value;
      saveDraft();
      syncPaperView(true);
    });
    el.fieldSumSupply.addEventListener('blur', () => {
      if (state.manualSumSupply !== null) {
        const formatted = sanitizeMoneyInput(state.manualSumSupply);
        state.manualSumSupply = formatted === '' ? null : formatted;
        saveDraft();
        syncPaperView(false);
      }
    });

    el.fieldSumTax.addEventListener('input', () => {
      state.manualSumTax = el.fieldSumTax.value;
      saveDraft();
      syncPaperView(true);
    });
    el.fieldSumTax.addEventListener('blur', () => {
      if (state.manualSumTax !== null) {
        const formatted = sanitizeMoneyInput(state.manualSumTax);
        state.manualSumTax = formatted === '' ? null : formatted;
        saveDraft();
        syncPaperView(false);
      }
    });

    el.fieldPrevBalance.addEventListener('input', () => {
      state.prevBalance = el.fieldPrevBalance.value;
      state.manualGrandTotal = null;
      state.manualRemaining = null;
      saveDraft();
      syncPaperView(true);
    });
    el.fieldPrevBalance.addEventListener('blur', () => {
      state.prevBalance = sanitizeMoneyInput(state.prevBalance);
      saveDraft();
      syncPaperView(false);
    });

    el.fieldGrandTotal.addEventListener('input', () => {
      state.manualGrandTotal = el.fieldGrandTotal.value;
      state.manualRemaining = null;
      saveDraft();
      syncPaperView(true);
    });
    el.fieldGrandTotal.addEventListener('blur', () => {
      if (state.manualGrandTotal !== null) {
        const formatted = sanitizeMoneyInput(state.manualGrandTotal);
        state.manualGrandTotal = formatted === '' ? null : formatted;
        saveDraft();
        syncPaperView(false);
      }
    });

    el.fieldPaid.addEventListener('input', () => {
      state.paid = el.fieldPaid.value;
      state.manualRemaining = null;
      saveDraft();
      syncPaperView(true);
    });
    el.fieldPaid.addEventListener('blur', () => {
      state.paid = sanitizeMoneyInput(state.paid);
      saveDraft();
      syncPaperView(false);
    });

    el.fieldRemaining.addEventListener('input', () => {
      state.manualRemaining = el.fieldRemaining.value;
      saveDraft();
    });
    el.fieldRemaining.addEventListener('blur', () => {
      if (state.manualRemaining !== null) {
        const formatted = sanitizeMoneyInput(state.manualRemaining);
        state.manualRemaining = formatted === '' ? null : formatted;
        saveDraft();
        syncPaperView(false);
      }
    });

    // 품목 테이블 입력 & 위/아래 화살표 이동
    el.itemsTbody.addEventListener('input', (e) => {
      const input = e.target.closest('input[data-row]');
      if (!input) return;
      handleRowFieldChange(Number(input.dataset.row), input.dataset.field, input.value, false);
    });

    el.itemsTbody.addEventListener('blur', (e) => {
      const input = e.target.closest('input[data-row]');
      if (!input) return;
      handleRowFieldBlur(Number(input.dataset.row), input.dataset.field, input);
    }, true);

    el.itemsTbody.addEventListener('keydown', (e) => {
      const input = e.target.closest('input[data-row]');
      if (!input) return;
      const rowIdx = Number(input.dataset.row);
      const field = input.dataset.field;
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        const next = el.itemsTbody.querySelector(`input[data-row="${rowIdx + 1}"][data-field="${field}"]`);
        if (next) next.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = el.itemsTbody.querySelector(`input[data-row="${rowIdx - 1}"][data-field="${field}"]`);
        if (prev) prev.focus();
      }
    });

    // 간편 입력 화면 이벤트
    el.easyDate.addEventListener('change', () => {
      const val = el.easyDate.value;
      if (val) {
        const [y, m, d] = val.split('-');
        state.year = y.slice(-2);
        state.month = String(Number(m));
        state.day = String(Number(d));
      } else {
        state.year = '';
        state.month = '';
        state.day = '';
      }
      saveDraft();
      syncPaperView(false);
    });

    el.easyRecipient.addEventListener('input', () => {
      state.recipient = el.easyRecipient.value;
      saveDraft();
      syncPaperView(false);
    });
    el.easyVolume.addEventListener('input', () => {
      state.volume = el.easyVolume.value;
      saveDraft();
      syncPaperView(false);
    });
    el.easyIssue.addEventListener('input', () => {
      state.issue = el.easyIssue.value;
      saveDraft();
      syncPaperView(false);
    });
    el.easyReceiver.addEventListener('input', () => {
      state.receiver = el.easyReceiver.value;
      saveDraft();
      syncPaperView(false);
    });

    el.easyPrevBalance.addEventListener('input', () => {
      state.prevBalance = el.easyPrevBalance.value;
      state.manualGrandTotal = null;
      state.manualRemaining = null;
      saveDraft();
      syncPaperView(false);
      updateEasySummaries();
    });
    el.easyPrevBalance.addEventListener('blur', () => {
      state.prevBalance = sanitizeMoneyInput(state.prevBalance);
      el.easyPrevBalance.value = state.prevBalance;
      saveDraft();
      syncPaperView(false);
      updateEasySummaries();
    });

    el.easyPaid.addEventListener('input', () => {
      state.paid = el.easyPaid.value;
      state.manualRemaining = null;
      saveDraft();
      syncPaperView(false);
      updateEasySummaries();
    });
    el.easyPaid.addEventListener('blur', () => {
      state.paid = sanitizeMoneyInput(state.paid);
      el.easyPaid.value = state.paid;
      saveDraft();
      syncPaperView(false);
      updateEasySummaries();
    });

    el.easyRemaining.addEventListener('input', () => {
      state.manualRemaining = el.easyRemaining.value;
      saveDraft();
      syncPaperView(false);
    });
    el.easyRemaining.addEventListener('blur', () => {
      if (state.manualRemaining !== null) {
        const formatted = sanitizeMoneyInput(state.manualRemaining);
        state.manualRemaining = formatted === '' ? null : formatted;
        el.easyRemaining.value = formatted;
        saveDraft();
        syncPaperView(false);
      }
    });

    el.btnEasyAddRow.addEventListener('click', () => {
      if (easyVisibleRows < ROW_COUNT) {
        easyVisibleRows++;
        renderEasyEditor();
      }
    });

    el.easyItemsList.addEventListener('input', (e) => {
      const input = e.target.closest('input[data-easy-row]');
      if (!input) return;
      handleRowFieldChange(Number(input.dataset.easyRow), input.dataset.field, input.value, true);
    });

    el.easyItemsList.addEventListener('blur', (e) => {
      const input = e.target.closest('input[data-easy-row]');
      if (!input) return;
      handleRowFieldBlur(Number(input.dataset.easyRow), input.dataset.field, input);
    }, true);

    el.easyItemsList.addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-remove-row]');
      if (!removeBtn) return;
      const idx = Number(removeBtn.dataset.removeRow);
      state.rows.splice(idx, 1);
      state.rows.push(createEmptyRow());
      easyVisibleRows = Math.max(1, easyVisibleRows - 1);
      clearTotalOverrides();
      saveDraft();
      syncPaperView(false);
      renderEasyEditor();
    });
  }

  /* =========================================================
     초기 실행
     ========================================================= */
  function init() {
    buildItemsTable();
    bindEvents();
    syncPaperView(false);
    updateHistoryBadge();
    updateMobilePaperScale();
  }

  init();
})();
