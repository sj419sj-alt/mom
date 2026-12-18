(() => {
  'use strict';

  const ROW_COUNT = 14;
  const PAPER_BASE_WIDTH = 740;
  const DRAFT_STORAGE_KEY = 'seonjin_statement_draft_v1';

  // 선택 가능한 고정 공급자 정보 (오순자 / 허중완)
  const SUPPLIERS = Object.freeze({
    oh: Object.freeze({
      id: 'oh',
      regNo: '467-21-01925',
      companyName: '선진종합중기',
      ceoName: '오순자',
      addressLine1: '부산광역시 동래구 미남로',
      addressLine2: '38번길9(사직동)',
      bizType: '건 설 업',
      bizItem: '건설기계대여업',
    }),
    heo: Object.freeze({
      id: 'heo',
      regNo: '606-14-76265',
      companyName: '선진종합중기',
      ceoName: '허중완',
      addressLine1: '부산광역시 동래구 미남로',
      addressLine2: '38번길9(사직동)',
      bizType: '건설기계 도급 및 대여',
      bizItem: '중기 대여',
    }),
  });

  function getCurrentSupplier() {
    return SUPPLIERS[state.supplierId] || SUPPLIERS.oh;
  }

  function createEmptyRow() {
    return {
      md: '',
      item: '',
      spec: '',
      qty: '',
      unitPrice: '',
      supply: '',
      tax: '',
      manualSupply: false,
    };
  }

  function normalizeRow(raw) {
    const base = createEmptyRow();
    if (!raw) return base;
    const merged = { ...base, ...raw };
    if (!merged.md && (raw.month || raw.day)) {
      merged.md = [raw.month, raw.day].filter(Boolean).join('/');
    }
    delete merged.month;
    delete merged.day;
    return merged;
  }

  function formatMdLive(str) {
    const raw = String(str || '');
    if (/^\d{4}$/.test(raw)) {
      return `${raw.slice(0, 2)}/${raw.slice(2)}`;
    }
    if (/^\d{1,2}[.\-\s]\d{0,2}$/.test(raw)) {
      return raw.replace(/[.\-\s]/, '/');
    }
    return raw;
  }

  function formatMdInput(str) {
    const trimmed = String(str || '').trim();
    if (!trimmed) return '';
    if (/^\d{1,2}[.\-\s]\d{1,2}$/.test(trimmed)) {
      return trimmed.replace(/[.\-\s]+/, '/');
    }
    if (/^\d{4}$/.test(trimmed)) {
      return `${trimmed.slice(0, 2)}/${trimmed.slice(2)}`;
    }
    return trimmed;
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
      supplierId: 'oh',
      volume: '',
      issue: '',
      copyType: '공급받는자용',
      year: today.year,
      month: today.month,
      day: today.day,
      recipient: '',
      rows: Array.from({ length: ROW_COUNT }, createEmptyRow),
      sumUnitNote: '',
      prevBalance: '',
      paid: '',
      receiver: '',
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
  let currentZoomScale = null; // null이면 자동 맞춤(fit) 또는 크게 보기(1.0)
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
    statementSheet: document.getElementById('statement-sheet'),
    btnToggleFit: document.getElementById('btn-toggle-fit'),

    saveImageBtns: document.querySelectorAll('.js-save-image'),
    printBtns: document.querySelectorAll('.js-print'),

    btnReset: document.getElementById('btn-reset'),

    btnSupplierOh: document.getElementById('btn-supplier-oh'),
    btnSupplierHeo: document.getElementById('btn-supplier-heo'),
    btnCopyReceiver: document.getElementById('btn-copy-receiver'),
    btnCopySupplier: document.getElementById('btn-copy-supplier'),

    supRegNo: document.getElementById('sup-reg-no'),
    supCompany: document.getElementById('sup-company'),
    supCeo: document.getElementById('sup-ceo'),
    supBizType: document.getElementById('sup-biz-type'),
    supBizItem: document.getElementById('sup-biz-item'),
    displayCopyType: document.getElementById('display-copy-type'),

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
     긴 거래처명 자동 크기·높이 조절 (절대 잘리지 않도록)
     ========================================================= */
  function adjustRecipientDisplay() {
    const ta = el.fieldRecipient;
    if (!ta) return;
    const len = ta.value.trim().length;

    let fontSize = 21;
    if (len > 22) fontSize = 13;
    else if (len > 16) fontSize = 14.5;
    else if (len > 11) fontSize = 16.5;
    else if (len > 7) fontSize = 18.5;

    ta.style.fontSize = `${fontSize}px`;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(78, Math.max(30, ta.scrollHeight))}px`;
  }

  /* =========================================================
     자동 계산 로직 (수량 × 단가 → 공급가액, 세액은 직접 입력)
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
    } catch (_) {}
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rows)) return null;
      const base = createInitialState();
      const today = getTodayParts();
      const merged = {
        ...base,
        ...parsed,
        // 사이트에 들어올 때마다 날짜는 항상 오늘 날짜로 표시
        year: today.year,
        month: today.month,
        day: today.day,
      };
      merged.rows = Array.from({ length: ROW_COUNT }, (_, i) => normalizeRow(parsed.rows[i]));
      return merged;
    } catch (_) {
      return null;
    }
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
        <td><input type="text" class="cell-input align-center md-single-input" data-row="${i}" data-field="md" maxlength="5" aria-label="${i + 1}번째 줄 월일 (예: 12/16)" /></td>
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

    // 사업자 전환
    const supplier = getCurrentSupplier();
    const isOh = supplier.id === 'oh';
    el.btnSupplierOh.classList.toggle('active', isOh);
    el.btnSupplierOh.setAttribute('aria-pressed', String(isOh));
    el.btnSupplierHeo.classList.toggle('active', !isOh);
    el.btnSupplierHeo.setAttribute('aria-pressed', String(!isOh));

    el.supRegNo.textContent = supplier.regNo;
    el.supCompany.textContent = supplier.companyName;
    el.supCeo.textContent = supplier.ceoName;
    el.supBizType.textContent = supplier.bizType;
    el.supBizType.classList.toggle('long-text', supplier.bizType.length > 8);
    el.supBizItem.textContent = supplier.bizItem;

    // 용도 전환 (공급받는자용: 검정 양식 / 공급자용: 적색 양식)
    const isSupplierCopy = state.copyType === '공급자용';
    el.btnCopyReceiver.classList.toggle('active', !isSupplierCopy);
    el.btnCopyReceiver.setAttribute('aria-pressed', String(!isSupplierCopy));
    el.btnCopySupplier.classList.toggle('active', isSupplierCopy);
    el.btnCopySupplier.setAttribute('aria-pressed', String(isSupplierCopy));
    el.displayCopyType.textContent = state.copyType;
    el.statementSheet.dataset.copyTheme = isSupplierCopy ? 'supplier' : 'receiver';

    setVal(el.fieldVolume, state.volume);
    setVal(el.fieldIssue, state.issue);
    setVal(el.fieldYear, state.year);
    setVal(el.fieldMonth, state.month);
    setVal(el.fieldDay, state.day);
    setVal(el.fieldRecipient, state.recipient);
    adjustRecipientDisplay();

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
      if (r.md || r.item || r.spec || r.qty || r.unitPrice || r.supply || r.tax) {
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
            <label>월일</label>
            <input type="text" data-easy-row="${i}" data-field="md" maxlength="5" placeholder="예: 12/16" value="${escapeAttr(r.md)}" />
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
            <label>세액 (필요 시 입력)</label>
            <input type="text" data-easy-row="${i}" data-field="tax" inputmode="numeric" placeholder="비워두셔도 됩니다" value="${escapeAttr(r.tax)}" />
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
  function handleRowFieldChange(rowIndex, field, rawValue, isFromEasy = false, sourceInput = null) {
    const row = state.rows[rowIndex];
    if (!row) return;

    if (field === 'md') {
      const liveVal = formatMdLive(rawValue);
      row.md = liveVal;
      if (sourceInput && sourceInput.value !== liveVal) {
        sourceInput.value = liveVal;
      }
    } else if (field === 'supply') {
      row.supply = rawValue;
      row.manualSupply = rawValue.trim() !== '';
    } else if (field === 'qty' || field === 'unitPrice') {
      row[field] = rawValue;
      row.manualSupply = false;
      recalculateRow(row);
    } else {
      row[field] = rawValue;
    }

    clearTotalOverrides();
    saveDraft();
    syncPaperView(true);

    if (isFromEasy) {
      const card = el.easyItemsList.querySelector(`[data-easy-row="${rowIndex}"]`);
      if (card) {
        const supInput = card.querySelector('input[data-field="supply"]');
        if (supInput && document.activeElement !== supInput) supInput.value = row.supply;
      }
      updateEasySummaries();
    }
  }

  function handleRowFieldBlur(rowIndex, field, inputEl) {
    const row = state.rows[rowIndex];
    if (!row) return;

    if (field === 'md') {
      const formatted = formatMdInput(row.md);
      row.md = formatted;
      if (inputEl) inputEl.value = formatted;
      saveDraft();
      syncPaperView(false);
      return;
    }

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
     모바일 용지 스케일링 & 두 손가락 핀치 줌 (인/아웃 모두 지원)
     ========================================================= */
  function getFitScale() {
    const stageWidth = el.paperView.clientWidth;
    if (window.innerWidth > 820 || stageWidth >= PAPER_BASE_WIDTH) {
      return 1;
    }
    return Math.max(0.4, (stageWidth - 2) / PAPER_BASE_WIDTH);
  }

  function applyPaperScale(scale) {
    const fitScale = getFitScale();
    const sheetHeight = el.statementSheet.offsetHeight;

    if (window.innerWidth > 820) {
      el.paperScaler.style.transform = '';
      el.paperScaler.style.width = '';
      el.paperScaler.style.height = '';
      el.paperView.style.overflowX = 'auto';
      currentZoomScale = null;
      return;
    }

    const clamped = Math.min(1.6, Math.max(fitScale, scale));
    currentZoomScale = clamped;
    const isAtFit = clamped <= fitScale + 0.015;
    mobileFitMode = isAtFit;

    el.paperScaler.style.transform = Math.abs(clamped - 1) < 0.005 ? '' : `scale(${clamped})`;
    el.paperScaler.style.width = `${Math.ceil(PAPER_BASE_WIDTH * clamped)}px`;
    el.paperScaler.style.height = `${Math.ceil(sheetHeight * clamped)}px`;
    el.paperView.style.overflowX = isAtFit ? 'hidden' : 'auto';
    if (isAtFit) {
      el.paperView.scrollLeft = 0;
    }
    el.btnToggleFit.textContent = isAtFit ? '크게 보기' : '한눈에 보기';
  }

  function updateMobilePaperScale() {
    const fitScale = getFitScale();
    if (window.innerWidth > 820) {
      applyPaperScale(1);
      return;
    }
    if (mobileFitMode) {
      applyPaperScale(fitScale);
    } else {
      applyPaperScale(currentZoomScale && currentZoomScale > fitScale + 0.015 ? currentZoomScale : 1);
    }
  }

  function setupPinchZoom() {
    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let isPinching = false;

    const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    el.paperView.addEventListener(
      'touchstart',
      (e) => {
        if (window.innerWidth > 820) return;
        if (e.touches.length === 2) {
          isPinching = true;
          pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
          pinchStartScale = currentZoomScale || (mobileFitMode ? getFitScale() : 1);
        }
      },
      { passive: true }
    );

    el.paperView.addEventListener(
      'touchmove',
      (e) => {
        if (!isPinching || e.touches.length !== 2 || pinchStartDist <= 0) return;
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const nextScale = pinchStartScale * (dist / pinchStartDist);
        applyPaperScale(nextScale);
      },
      { passive: false }
    );

    const endPinch = (e) => {
      if (e.touches.length < 2) {
        isPinching = false;
        pinchStartDist = 0;
      }
    };
    el.paperView.addEventListener('touchend', endPinch, { passive: true });
    el.paperView.addEventListener('touchcancel', endPinch, { passive: true });
  }

  /* =========================================================
     고화질 PNG 렌더링 (상·하·좌·우 4면 여백 100% 동일!)
     - 공급받는자용(검정) / 공급자용(적색) 테마 동일 반영
     - 긴 거래처명 2줄 자동 줄바꿈 + 크기 자동 맞춤
     ========================================================= */
  async function renderStatementToCanvas() {
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch (_) {}
    }

    // 실제 표 높이를 정확히 합산해 상하좌우 4면 여백을 72px로 완전히 통일
    const MARGIN = 72;
    const contentW = 1482;

    const topH = 104;
    const r1H = 82;
    const r2H = 86;
    const r3H = 106;
    const r4H = 90;
    const metaH = r1H + r2H + r3H + r4H; // 364
    const totalBarH = 112;
    const thH = 74;
    const rowH = 74;
    const subH = 78;
    const ftH1 = 80;
    const ftH2 = 82;

    const contentH = topH + metaH + totalBarH + thH + ROW_COUNT * rowH + subH + ftH1 + ftH2;
    const W = contentW + MARGIN * 2; // 1626
    const H = contentH + MARGIN * 2; // 2074 (상·하·좌·우 모두 정확히 72px)

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const FONT_SANS = '"Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    const isSupplierCopy = state.copyType === '공급자용';
    const FORM_INK = isSupplierCopy ? '#b91c1c' : '#111111';
    const STAMP_INK = '#1d4ed8';
    const ENTRY_INK = '#111111';

    const X0 = MARGIN;
    const X1 = MARGIN + contentW;

    const colRatios = [0.086, 0.294, 0.11, 0.098, 0.117, 0.175, 0.12];
    const colXs = [X0];
    let accX = X0;
    for (let i = 0; i < colRatios.length; i++) {
      accX = i === colRatios.length - 1 ? X1 : Math.round(accX + contentW * colRatios[i]);
      colXs.push(accX);
    }

    const line = (x1, y1, x2, y2, width = 2, color = FORM_INK) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    const drawTextFit = (text, x, y, maxW, fontSize, weight = '600', align = 'center', color = FORM_INK) => {
      if (!text) return;
      let size = fontSize;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.font = `${weight} ${size}px ${FONT_SANS}`;
      while (maxW > 10 && ctx.measureText(text).width > maxW && size > 14) {
        size -= 1.5;
        ctx.font = `${weight} ${size}px ${FONT_SANS}`;
      }
      ctx.fillText(text, x, y);
    };

    // 긴 거래처명 2줄 자동 분할 출력
    const drawRecipientText = (rawText, centerX, centerY, maxW) => {
      const text = String(rawText || '').trim();
      if (!text) return;

      let lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (lines.length === 1) {
        ctx.font = `700 44px ${FONT_SANS}`;
        if (ctx.measureText(text).width > maxW && text.length >= 8) {
          const mid = Math.ceil(text.length / 2);
          const spaceIdx = text.lastIndexOf(' ', mid + 2);
          if (spaceIdx > 2 && spaceIdx < text.length - 1) {
            lines = [text.slice(0, spaceIdx).trim(), text.slice(spaceIdx + 1).trim()];
          } else {
            lines = [text.slice(0, mid), text.slice(mid)];
          }
        }
      }

      if (lines.length === 1) {
        drawTextFit(lines[0], centerX, centerY, maxW, 44, '700', 'center', ENTRY_INK);
      } else {
        const line1 = lines[0];
        const line2 = lines.slice(1).join(' ');
        drawTextFit(line1, centerX, centerY - 24, maxW, 34, '700', 'center', ENTRY_INK);
        drawTextFit(line2, centerX, centerY + 24, maxW, 34, '700', 'center', ENTRY_INK);
      }
    };

    const totals = computeTotals();
    let y = MARGIN;

    // -----------------------------------------
    // 1. 최상단 헤더 (권 / 호 / 거래명세표)
    // -----------------------------------------
    const bookGroupW = Math.round(contentW * 0.32);
    const bookHalfW = Math.round(bookGroupW / 2);

    line(X0 + bookHalfW, y, X0 + bookHalfW, y + topH, 2);
    line(X0 + bookGroupW, y, X0 + bookGroupW, y + topH, 2.4);

    drawTextFit('권', X0 + bookHalfW - 22, y + topH / 2, 40, 32, '700', 'right', FORM_INK);
    drawTextFit(state.volume, X0 + bookHalfW - 58, y + topH / 2, bookHalfW - 72, 30, '700', 'right', ENTRY_INK);

    drawTextFit('호', X0 + bookGroupW - 22, y + topH / 2, 40, 32, '700', 'right', FORM_INK);
    drawTextFit(state.issue, X0 + bookGroupW - 58, y + topH / 2, bookHalfW - 72, 30, '700', 'right', ENTRY_INK);

    const titleAreaX = X0 + bookGroupW;
    const titleAreaW = contentW - bookGroupW;
    drawTextFit('거 래 명 세 표', titleAreaX + titleAreaW * 0.39, y + topH / 2, titleAreaW * 0.6, 54, '800', 'center', FORM_INK);
    drawTextFit(`(${state.copyType})`, titleAreaX + titleAreaW * 0.82, y + topH / 2 + 5, titleAreaW * 0.34, 31, '700', 'center', FORM_INK);

    y += topH;
    line(X0, y, X1, y, 3.6);

    // -----------------------------------------
    // 2. 상단 정보 (좌: 날짜/귀하 47%, 우: 공급자 고정 53% 파란 글씨)
    // -----------------------------------------
    const leftW = Math.round(contentW * 0.47);
    const rightX = X0 + leftW;
    const rightW = contentW - leftW;

    line(rightX, y, rightX, y + metaH, 3.6);
    line(X0, y + r1H, rightX, y + r1H, 2);
    line(X0, y + r1H + r2H + r3H, rightX, y + r1H + r2H + r3H, 2);

    // 날짜
    const dateMidY = y + r1H / 2;
    const yr = state.year ? state.year : '  ';
    const mo = state.month ? state.month : '  ';
    const da = state.day ? state.day : '  ';
    drawTextFit(`20 ${yr} 년   ${mo} 월   ${da} 일`, X0 + leftW / 2, dateMidY, leftW - 32, 34, '700', 'center', ENTRY_INK);

    // 귀하 (넓어진 영역 + 긴 거래처명 2줄 지원)
    const recMidY = y + r1H + (r2H + r3H) / 2;
    drawTextFit('귀하', rightX - 30, recMidY, 120, 50, '800', 'right', FORM_INK);
    drawRecipientText(state.recipient, X0 + (leftW - 140) / 2, recMidY, leftW - 166);

    // 아래와 같이 계산합니다
    drawTextFit('아래와 같이 계산합니다.', X0 + leftW / 2, y + r1H + r2H + r3H + r4H / 2, leftW - 30, 35, '700', 'center', FORM_INK);

    // 우측 공급자 고정 블록 (53%)
    const supLabelW = 132;
    const supSubLabelW = 54;
    const supSubValW = 244;
    const supMidValW = rightW - supLabelW - supSubLabelW - supSubValW;
    const supValX = rightX + supLabelW;
    const supSubLabelX = supValX + supMidValW;
    const supSubValX = supSubLabelX + supSubLabelW;

    line(supValX, y, supValX, y + metaH, 2);
    line(rightX, y + r1H, X1, y + r1H, 2);
    line(rightX, y + r1H + r2H, X1, y + r1H + r2H, 2);
    line(rightX, y + r1H + r2H + r3H, X1, y + r1H + r2H + r3H, 2);

    line(supSubLabelX, y + r1H, supSubLabelX, y + r1H + r2H, 2);
    line(supSubValX, y + r1H, supSubValX, y + r1H + r2H, 2);
    line(supSubLabelX, y + r1H + r2H + r3H, supSubLabelX, y + metaH, 2);
    line(supSubValX, y + r1H + r2H + r3H, supSubValX, y + metaH, 2);

    const supplier = getCurrentSupplier();

    // Row 1: 등록번호
    drawTextFit('등 록', rightX + supLabelW / 2, y + r1H * 0.33, supLabelW - 14, 28, '700');
    drawTextFit('번 호', rightX + supLabelW / 2, y + r1H * 0.70, supLabelW - 14, 28, '700');
    drawTextFit(supplier.regNo, supValX + (rightW - supLabelW) / 2, y + r1H / 2, rightW - supLabelW - 26, 44, '800', 'center', STAMP_INK);

    // Row 2: 상호 / 성명
    const r2Y = y + r1H;
    drawTextFit('상 호', rightX + supLabelW / 2, r2Y + r2H / 2, supLabelW - 14, 30, '700');
    drawTextFit(supplier.companyName, supValX + supMidValW / 2, r2Y + r2H / 2, supMidValW - 14, 37, '800', 'center', STAMP_INK);
    drawTextFit('성', supSubLabelX + supSubLabelW / 2, r2Y + r2H * 0.33, supSubLabelW - 8, 26, '700');
    drawTextFit('명', supSubLabelX + supSubLabelW / 2, r2Y + r2H * 0.70, supSubLabelW - 8, 26, '700');
    drawTextFit(supplier.ceoName, supSubValX + supSubValW / 2, r2Y + r2H / 2, supSubValW - 20, 36, '800', 'center', STAMP_INK);

    // Row 3: 사업장 소재지
    const r3Y = r2Y + r2H;
    drawTextFit('사업장', rightX + supLabelW / 2, r3Y + r3H * 0.35, supLabelW - 12, 27, '700');
    drawTextFit('소재지', rightX + supLabelW / 2, r3Y + r3H * 0.69, supLabelW - 12, 27, '700');
    drawTextFit(supplier.addressLine1, supValX + (rightW - supLabelW) / 2, r3Y + r3H * 0.35, rightW - supLabelW - 20, 31, '800', 'center', STAMP_INK);
    drawTextFit(supplier.addressLine2, supValX + (rightW - supLabelW) / 2, r3Y + r3H * 0.69, rightW - supLabelW - 20, 31, '800', 'center', STAMP_INK);

    // Row 4: 업태 / 종목
    const r4Y = r3Y + r3H;
    drawTextFit('업 태', rightX + supLabelW / 2, r4Y + r4H / 2, supLabelW - 14, 30, '700');
    drawTextFit(supplier.bizType, supValX + supMidValW / 2, r4Y + r4H / 2, supMidValW - 14, 32, '800', 'center', STAMP_INK);
    drawTextFit('종', supSubLabelX + supSubLabelW / 2, r4Y + r4H * 0.33, supSubLabelW - 8, 26, '700');
    drawTextFit('목', supSubLabelX + supSubLabelW / 2, r4Y + r4H * 0.70, supSubLabelW - 8, 26, '700');
    drawTextFit(supplier.bizItem, supSubValX + supSubValW / 2, r4Y + r4H / 2, supSubValW - 12, 29, '800', 'center', STAMP_INK);

    y += metaH;
    line(X0, y, X1, y, 4.4);

    // -----------------------------------------
    // 3. 합계 금액 바 (합계금액 옆 세로 구분선 = 월일 열선과 정렬)
    // -----------------------------------------
    const totalLabelW = colXs[1] - X0;
    line(colXs[1], y, colXs[1], y + totalBarH, 2);
    drawTextFit('합계', X0 + totalLabelW / 2, y + totalBarH * 0.34, totalLabelW - 10, 35, '800');
    drawTextFit('금액', X0 + totalLabelW / 2, y + totalBarH * 0.70, totalLabelW - 10, 35, '800');

    const wonAnchorX = X0 + contentW * 0.575;
    const barMidY = y + totalBarH / 2;
    drawTextFit(totals.totalKoreanStr, wonAnchorX - 18, barMidY, wonAnchorX - colXs[1] - 34, 40, '700', 'right', ENTRY_INK);
    drawTextFit('원정  ( ₩', wonAnchorX, barMidY, 195, 42, '800', 'left', FORM_INK);
    drawTextFit(totals.totalNumberStr, X1 - 56, barMidY, X1 - (wonAnchorX + 175) - 56, 44, '800', 'right', ENTRY_INK);
    drawTextFit(')', X1 - 24, barMidY, 30, 44, '700', 'right', FORM_INK);

    y += totalBarH;
    line(X0, y, X1, y, 4.4);

    // -----------------------------------------
    // 4. 품목 내역 테이블 (7열 × 14행 + 계)
    // -----------------------------------------
    const tableStartY = y;

    const headers = ['월일', '품       목', '규 격', '수 량', '단 가', '공급가액', '세 액'];
    for (let c = 0; c < headers.length; c++) {
      const cx = (colXs[c] + colXs[c + 1]) / 2;
      drawTextFit(headers[c], cx, y + thH / 2, colXs[c + 1] - colXs[c] - 12, 33, '700', 'center', FORM_INK);
    }

    y += thH;
    line(X0, y, X1, y, 3.2);

    for (let r = 0; r < ROW_COUNT; r++) {
      const rowData = state.rows[r];
      const ryMid = y + rowH / 2;

      if (rowData.md) {
        drawTextFit(rowData.md, (colXs[0] + colXs[1]) / 2, ryMid, colXs[1] - colXs[0] - 14, 30, '500', 'center', ENTRY_INK);
      }
      drawTextFit(rowData.item, colXs[1] + 16, ryMid, colXs[2] - colXs[1] - 30, 31, '500', 'left', ENTRY_INK);
      drawTextFit(rowData.spec, (colXs[2] + colXs[3]) / 2, ryMid, colXs[3] - colXs[2] - 16, 30, '500', 'center', ENTRY_INK);
      drawTextFit(rowData.qty, colXs[4] - 14, ryMid, colXs[4] - colXs[3] - 24, 30, '500', 'right', ENTRY_INK);
      drawTextFit(rowData.unitPrice, colXs[5] - 14, ryMid, colXs[5] - colXs[4] - 24, 30, '500', 'right', ENTRY_INK);
      drawTextFit(rowData.supply, colXs[6] - 14, ryMid, colXs[6] - colXs[5] - 24, 31, '600', 'right', ENTRY_INK);
      drawTextFit(rowData.tax, colXs[7] - 14, ryMid, colXs[7] - colXs[6] - 24, 30, '500', 'right', ENTRY_INK);

      y += rowH;
      line(X0, y, X1, y, r === ROW_COUNT - 1 ? 3 : 1.8);
    }

    const tableBodyEndY = y;
    const subtotalEndY = y + subH;
    line(colXs[1], tableStartY, colXs[1], tableBodyEndY, 2);
    line(colXs[2], tableStartY, colXs[2], tableBodyEndY, 2);
    for (let c = 3; c < colXs.length - 1; c++) {
      line(colXs[c], tableStartY, colXs[c], subtotalEndY, 2);
    }

    // 계 행
    const subMidY = y + subH / 2;
    drawTextFit('계', (colXs[0] + colXs[3]) / 2, subMidY, 120, 36, '800', 'center', FORM_INK);
    drawTextFit(totals.sumQtyStr, colXs[4] - 14, subMidY, colXs[4] - colXs[3] - 24, 31, '700', 'right', ENTRY_INK);
    drawTextFit(state.sumUnitNote, colXs[5] - 14, subMidY, colXs[5] - colXs[4] - 24, 30, '600', 'right', ENTRY_INK);
    drawTextFit(totals.sumSupplyStr, colXs[6] - 14, subMidY, colXs[6] - colXs[5] - 24, 32, '700', 'right', ENTRY_INK);
    drawTextFit(totals.sumTaxStr, colXs[7] - 14, subMidY, colXs[7] - colXs[6] - 24, 31, '700', 'right', ENTRY_INK);

    y = subtotalEndY;
    line(X0, y, X1, y, 3.2);

    // -----------------------------------------
    // 5. 하단 정산 영역 (계 우측선 colXs[3] & 단가|공급가액선 colXs[5] 정확히 일치)
    // -----------------------------------------
    const f1x1 = X0 + Math.round(contentW * 0.155);
    const f1x2 = colXs[3];
    const f1x3 = colXs[5];

    line(f1x1, y, f1x1, y + ftH1, 2);
    line(f1x2, y, f1x2, y + ftH1, 2);
    line(f1x3, y, f1x3, y + ftH1, 2);

    const ft1MidY = y + ftH1 / 2;
    drawTextFit('전 잔 금', (X0 + f1x1) / 2, ft1MidY, f1x1 - X0 - 16, 33, '700', 'center', FORM_INK);
    drawTextFit(state.prevBalance, f1x2 - 18, ft1MidY, f1x2 - f1x1 - 30, 32, '600', 'right', ENTRY_INK);
    drawTextFit('합   계', (f1x2 + f1x3) / 2, ft1MidY, f1x3 - f1x2 - 16, 33, '700', 'center', FORM_INK);
    drawTextFit(totals.grandTotalStr, X1 - 18, ft1MidY, X1 - f1x3 - 30, 34, '700', 'right', ENTRY_INK);

    y += ftH1;
    line(X0, y, X1, y, 2.8);

    const f2x1 = X0 + Math.round(contentW * 0.105);
    const f2x2 = f2x1 + Math.round(contentW * 0.23);
    const f2x3 = f2x2 + Math.round(contentW * 0.105);
    const f2x4 = f2x3 + Math.round(contentW * 0.235);
    const f2x5 = f2x4 + Math.round(contentW * 0.105);

    [f2x1, f2x2, f2x3, f2x4, f2x5].forEach((fx) => line(fx, y, fx, y + ftH2, 2));

    const ft2MidY = y + ftH2 / 2;
    drawTextFit('입 금', (X0 + f2x1) / 2, ft2MidY, f2x1 - X0 - 12, 33, '700', 'center', FORM_INK);
    drawTextFit(state.paid, f2x2 - 16, ft2MidY, f2x2 - f2x1 - 28, 32, '600', 'right', ENTRY_INK);
    drawTextFit('잔 금', (f2x2 + f2x3) / 2, ft2MidY, f2x3 - f2x2 - 12, 33, '700', 'center', FORM_INK);
    drawTextFit(totals.remainingStr, f2x4 - 16, ft2MidY, f2x4 - f2x3 - 28, 32, '700', 'right', ENTRY_INK);
    drawTextFit('인수자', (f2x4 + f2x5) / 2, ft2MidY, f2x5 - f2x4 - 10, 32, '700', 'center', FORM_INK);
    drawTextFit(state.receiver, f2x5 + (X1 - f2x5 - 66) / 2, ft2MidY, X1 - f2x5 - 76, 32, '600', 'center', ENTRY_INK);

    // 인수자 (인)
    const recSealX = X1 - 36;
    ctx.beginPath();
    ctx.arc(recSealX, ft2MidY, 21, 0, Math.PI * 2);
    ctx.strokeStyle = FORM_INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    drawTextFit('인', recSealX, ft2MidY + 1, 30, 23, '700', 'center', FORM_INK);

    const bottomY = y + ftH2;

    // 전체 외곽 굵은 테두리 (상·하·좌·우 여백 모두 정확히 72px)
    ctx.strokeStyle = FORM_INK;
    ctx.lineWidth = 4.2;
    ctx.strokeRect(X0, MARGIN, contentW, bottomY - MARGIN);

    return canvas;
  }

  function buildFileName() {
    const supplier = getCurrentSupplier();
    const yy = state.year ? `20${state.year.padStart(2, '0')}` : '';
    const mm = state.month ? state.month.padStart(2, '0') : '';
    const dd = state.day ? state.day.padStart(2, '0') : '';
    const datePart = yy && mm && dd ? `${yy}${mm}${dd}` : '날짜미지정';
    const recClean = (state.recipient || '').trim().replace(/[\\/:*?"<>|\s]+/g, '_');
    return `선진종합중기_${supplier.ceoName}_${state.copyType}_${datePart}${recClean ? '_' + recClean : ''}.png`;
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

    const prevTransform = el.paperScaler.style.transform;
    const prevWidth = el.paperScaler.style.width;
    const prevHeight = el.paperScaler.style.height;
    el.paperScaler.style.transform = '';
    el.paperScaler.style.width = '';
    el.paperScaler.style.height = '';

    const restore = () => {
      el.paperScaler.style.transform = prevTransform;
      el.paperScaler.style.width = prevWidth;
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
    setTimeout(restore, 1000);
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
    // 주요 실행 버튼 (갤러리 저장 / 인쇄하기)
    el.saveImageBtns.forEach((btn) => btn.addEventListener('click', openGallerySaveModal));
    el.printBtns.forEach((btn) => btn.addEventListener('click', printStatement));

    // 모달 버튼
    el.btnModalDownload.addEventListener('click', () => {
      if (!lastGeneratedDataUrl) return;
      triggerDownload(lastGeneratedDataUrl, lastGeneratedFileName);
      showToast('사진 파일이 다운로드되었습니다! 갤러리를 확인해 보세요.');
    });
    el.btnModalShare.addEventListener('click', shareGeneratedImage);

    // 모달 닫기
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-close');
        document.getElementById(targetId).classList.add('hidden');
      });
    });

    el.imageModal.addEventListener('click', (e) => {
      if (e.target === el.imageModal) el.imageModal.classList.add('hidden');
    });

    // 초기화
    el.btnReset.addEventListener('click', () => {
      const ok = window.confirm('입력한 내용을 모두 비우고 새 거래명세표를 작성할까요?\n(선택한 사업자·용도 설정은 그대로 유지됩니다)');
      if (!ok) return;
      const keepSupplier = state.supplierId;
      const keepCopyType = state.copyType;
      state = createInitialState();
      state.supplierId = keepSupplier;
      state.copyType = keepCopyType;
      easyVisibleRows = 1;
      saveDraft();
      syncPaperView(false);
      if (currentView === 'easy') renderEasyEditor();
      showToast('새 거래명세표로 초기화했습니다.');
    });

    // 사업자 선택 (오순자 / 허중완)
    const selectSupplier = (supplierId) => {
      if (!SUPPLIERS[supplierId] || state.supplierId === supplierId) return;
      state.supplierId = supplierId;
      saveDraft();
      syncPaperView(false);
      showToast(`${SUPPLIERS[supplierId].ceoName} 사업자 정보로 변경했습니다.`);
    };
    el.btnSupplierOh.addEventListener('click', () => selectSupplier('oh'));
    el.btnSupplierHeo.addEventListener('click', () => selectSupplier('heo'));

    // 용도 선택 (공급받는자용: 검정 / 공급자용: 적색)
    const selectCopyType = (copyType) => {
      if (state.copyType === copyType) return;
      state.copyType = copyType;
      saveDraft();
      syncPaperView(false);
      showToast(
        copyType === '공급자용'
          ? '공급자용(적색 양식)으로 변경했습니다.'
          : '공급받는자용(검정 양식)으로 변경했습니다.'
      );
    };
    el.btnCopyReceiver.addEventListener('click', () => selectCopyType('공급받는자용'));
    el.btnCopySupplier.addEventListener('click', () => selectCopyType('공급자용'));

    // 화면 전환
    el.tabPaper.addEventListener('click', () => switchView('paper'));
    el.tabEasy.addEventListener('click', () => switchView('easy'));
    el.btnEasyPreview.addEventListener('click', () => {
      switchView('paper');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // 모바일 한눈에 보기 / 크게 보기 (핀치 줌과 연동)
    el.btnToggleFit.addEventListener('click', () => {
      mobileFitMode = !mobileFitMode;
      currentZoomScale = mobileFitMode ? getFitScale() : 1;
      updateMobilePaperScale();
    });
    window.addEventListener('resize', () => {
      if (mobileFitMode) currentZoomScale = null;
      updateMobilePaperScale();
    });

    // 상단 기본 필드 이벤트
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
    bindSimple(el.fieldSumUnit, 'sumUnitNote');
    bindSimple(el.fieldReceiver, 'receiver');

    // 거래처명 (긴 이름 자동 줄바꿈 & 글자 크기 조절)
    el.fieldRecipient.addEventListener('input', () => {
      state.recipient = el.fieldRecipient.value;
      adjustRecipientDisplay();
      saveDraft();
    });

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

    // 품목 테이블 입력 & 화살표 이동
    el.itemsTbody.addEventListener('input', (e) => {
      const input = e.target.closest('input[data-row]');
      if (!input) return;
      handleRowFieldChange(Number(input.dataset.row), input.dataset.field, input.value, false, input);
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
      handleRowFieldChange(Number(input.dataset.easyRow), input.dataset.field, input.value, true, input);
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
    setupPinchZoom();
    syncPaperView(false);
    updateMobilePaperScale();
  }

  init();
})();
