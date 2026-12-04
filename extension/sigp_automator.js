(function () {
  'use strict';

  if (window.__SIGP_DIARIO_AUTOMATOR_LOADED__) return;
  window.__SIGP_DIARIO_AUTOMATOR_LOADED__ = true;

  const STORAGE_KEY = 'SIGP_DIARIO_AUTOMATOR_STATE_V1';
  const CUSTOM_DATA_KEY = 'SIGP_DIARIO_CUSTOM_DATA_V1';
  const MONTH_PREFIXES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function parseDateKey(ddmmyyyy) {
    const parts = (ddmmyyyy || '').split('/');
    if (parts.length !== 3) return 0;
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const y = parseInt(parts[2], 10);
    return y * 10000 + m * 100 + d;
  }

  function todayDateKey() {
    const now = new Date();
    return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  }

  // Built-in parser for vertical .txt diary files (as documented in PREENCHIMENTO.md)
  function parseDiarioText(rawText) {
    const normalized = (rawText || '').replace(/\r\n/g, '\n').trim();
    if (!normalized) throw new Error('O texto enviado está vazio.');

    // Support JSON array as well
    if (normalized.startsWith('[')) {
      const parsedJson = JSON.parse(normalized);
      if (!Array.isArray(parsedJson) || !parsedJson.length) {
        throw new Error('JSON inválido ou lista vazia.');
      }
      return parsedJson.map(item => ({
        date: String(item.date || '').trim(),
        weekday: String(item.weekday || 'Dia Letivo').trim(),
        items: Array.isArray(item.items) ? item.items.map(String) : [],
        optional: Boolean(item.optional)
      })).filter(item => /^\d{2}\/\d{2}\/\d{4}$/.test(item.date) && item.items.length > 0);
    }

    const blocks = normalized.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
    const entries = [];

    for (const block of blocks) {
      const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) continue;

      const header = lines[0];
      const rawItems = lines.slice(1);
      const dates = header.match(/\d{2}\/\d{2}\/\d{4}/g) || [];
      if (!dates.length) continue;

      const weekdayPart = header.split(/\s+[-–—]\s+/)[0].trim() || 'Dia Letivo';
      const headerLower = header.toLowerCase();
      const cleanedItems = rawItems.map(it =>
        it.replace(/\s*[—–-]\s*\(conte[uú]do em branco\)/ig, '').trim()
      ).filter(Boolean);

      // Skip explicit holidays or blank days
      if (
        cleanedItems.length === 1 &&
        (/^(?:[-•*]\s*)?feriado\b/i.test(cleanedItems[0]) ||
         /^(?:[-•*]\s*)?recesso\b/i.test(cleanedItems[0]) ||
         /\(em branco\)/i.test(cleanedItems[0]))
      ) {
        continue;
      }

      if (dates.length >= 2) {
        entries.push({
          date: dates[0],
          weekday: weekdayPart.replace(/\(.*?\)/g, '').trim() || 'Sexta-feira',
          items: cleanedItems,
          optional: false
        });
        entries.push({
          date: dates[1],
          weekday: 'Sábado Letivo',
          items: cleanedItems,
          optional: true
        });
      } else {
        const isOpt = headerLower.includes('opcional') || headerLower.includes('sabado') || headerLower.includes('sábado');
        entries.push({
          date: dates[0],
          weekday: weekdayPart,
          items: cleanedItems,
          optional: isOpt
        });
      }
    }

    if (!entries.length) {
      throw new Error('Nenhuma data válida (DD/MM/AAAA) com conteúdos foi encontrada. Verifique o formato no arquivo PREENCHIMENTO.md.');
    }
    return entries;
  }

  function loadDataset() {
    try {
      const customRaw = window.localStorage.getItem(CUSTOM_DATA_KEY);
      if (customRaw) {
        const parsed = JSON.parse(customRaw);
        if (parsed && Array.isArray(parsed.entries) && parsed.entries.length > 0) {
          return {
            isExample: false,
            label: parsed.label || `Diário Importado (${parsed.entries.length} datas)`,
            entries: parsed.entries
          };
        }
      }
    } catch (_) {}

    const fallback = window.__SIGP_DEFAULT_DIARIO__ || { isExample: true, label: 'Exemplo', entries: [] };
    return {
      isExample: Boolean(fallback.isExample),
      label: fallback.label || 'Dados padrão',
      entries: Array.isArray(fallback.entries) ? fallback.entries : []
    };
  }

  let dataset = loadDataset();

  function defaultState() {
    return {
      running: false,
      stepOne: false,
      phase: 'idle',
      activeDate: null,
      currentIndex: 0,
      doneDates: {},
      skippedDates: {},
      minimized: false,
      pos: null,
      settings: {
        format: 'com_traco',
        skipIfFilled: false,
        onlyUpToToday: true,
        delayMs: 650
      },
      logs: ['Extensão pronta. Carregue seu diário ou clique em Testar 1 Dia.']
    };
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const def = defaultState();
      return {
        ...def,
        ...parsed,
        settings: { ...def.settings, ...(parsed.settings || {}) },
        doneDates: parsed.doneDates || {},
        skippedDates: parsed.skippedDates || {},
        logs: Array.isArray(parsed.logs) && parsed.logs.length ? parsed.logs.slice(-45) : def.logs
      };
    } catch (_) {
      return defaultState();
    }
  }

  let state = loadState();
  let busyLock = false;
  let loopTimer = null;

  function saveState() {
    try {
      state.logs = (state.logs || []).slice(-45);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('[SIGP Automator] Erro ao salvar estado:', e);
    }
  }

  function nowTime() {
    return new Date().toTimeString().slice(0, 8);
  }

  function addLog(msg) {
    state.logs.push(`${nowTime()} — ${msg}`);
    if (state.logs.length > 45) state.logs = state.logs.slice(-45);
    saveState();
    renderPanel();
  }

  function getQueue() {
    const all = dataset.entries || [];
    if (!state.settings.onlyUpToToday) return all;
    const maxKey = todayDateKey();
    return all.filter(e => parseDateKey(e.date) <= maxKey);
  }

  function clampIndex(queue) {
    if (!queue.length) {
      state.currentIndex = 0;
      return;
    }
    if (state.currentIndex < 0) state.currentIndex = 0;
    if (state.currentIndex >= queue.length) state.currentIndex = queue.length - 1;
  }

  function findNextPendingIndex(queue, fromIdx) {
    for (let i = Math.max(0, fromIdx); i < queue.length; i++) {
      const dt = queue[i].date;
      if (!state.doneDates[dt] && !state.skippedDates[dt]) return i;
    }
    return -1;
  }

  function formatEntryText(entry) {
    if (!entry) return '';
    const mode = state.settings.format || 'com_traco';
    const lines = entry.items.map(line => {
      if (mode === 'sem_traco') return line.replace(/^-\s*/, '');
      return line.startsWith('-') ? line : `- ${line}`;
    });
    if (mode === 'com_data') {
      return `${entry.weekday} - ${entry.date}\n` + lines.join('\n');
    }
    return lines.join('\n');
  }

  function delay(ms) {
    return new Promise(res => setTimeout(res, ms));
  }

  function normalizeStr(s) {
    return (s || '')
      .toString()
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  async function waitForIdle(maxWaitMs = 8000) {
    const start = Date.now();
    await delay(180);
    while (Date.now() - start < maxWaitMs) {
      let jqBusy = false;
      let pfBusy = false;
      try {
        if (window.jQuery && typeof window.jQuery.active === 'number' && window.jQuery.active > 0) {
          jqBusy = true;
        }
        if (
          window.PrimeFaces &&
          window.PrimeFaces.ajax &&
          window.PrimeFaces.ajax.Queue &&
          typeof window.PrimeFaces.ajax.Queue.isEmpty === 'function' &&
          !window.PrimeFaces.ajax.Queue.isEmpty()
        ) {
          pfBusy = true;
        }
      } catch (_) {}
      if (!jqBusy && !pfBusy) {
        await delay(120);
        return true;
      }
      await delay(150);
    }
    return false;
  }

  function getCalendarRoot() {
    const dp = document.querySelector('.ui-datepicker-inline, .p-datepicker-inline, .ui-datepicker, .p-datepicker');
    if (dp && isVisible(dp)) return dp;

    const selects = Array.from(document.querySelectorAll('select')).filter(isVisible);
    for (const sel of selects) {
      const optsText = Array.from(sel.options).map(o => normalizeStr(o.textContent)).join(' ');
      if (optsText.includes('set') && optsText.includes('dez')) {
        let parent = sel.parentElement;
        while (parent && parent !== document.body) {
          if (parent.querySelector('table')) return parent;
          parent = parent.parentElement;
        }
      }
    }
    return null;
  }

  function findButtonByText(label) {
    const target = normalizeStr(label);
    const candidates = Array.from(
      document.querySelectorAll('button, a, input[type="submit"], input[type="button"]')
    ).filter(el => !el.closest('#sigp-auto-panel') && isVisible(el));

    for (const el of candidates) {
      const spanTxt = el.querySelector('.ui-button-text');
      if (spanTxt && normalizeStr(spanTxt.textContent) === target) return el;
    }
    for (const el of candidates) {
      const val = el.tagName === 'INPUT' ? el.value : el.textContent;
      if (normalizeStr(val) === target) return el;
    }
    const re = new RegExp(`(^|\\s|save|arrow_back|check)${target}$`, 'i');
    for (const el of candidates) {
      const val = el.tagName === 'INPUT' ? el.value : el.textContent;
      if (re.test(normalizeStr(val))) return el;
    }
    return null;
  }

  function findActivityTextarea() {
    const textareas = Array.from(document.querySelectorAll('textarea')).filter(
      el => !el.closest('#sigp-auto-panel') && isVisible(el) && !el.disabled && !el.readOnly
    );
    if (!textareas.length) return null;
    for (const ta of textareas) {
      if (Number(ta.getAttribute('maxlength')) === 30000) return ta;
      const parentText = normalizeStr((ta.parentElement && ta.parentElement.textContent) || '');
      if (parentText.includes('caracteres restantes')) return ta;
    }
    return textareas[0];
  }

  function detectScreen() {
    if (findButtonByText('Salvar') && findActivityTextarea()) return 'FORM_SCREEN';
    if (getCalendarRoot() && findButtonByText('Acessar')) return 'CALENDAR_SCREEN';
    return 'OTHER_SCREEN';
  }

  function extractFormScreenDate() {
    const bodyText = document.body ? document.body.innerText : '';
    const mTrim = bodyText.match(/(?:Trimestre|Bimestre)\s*[-–—]\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (mTrim) return mTrim[1];
    const mAny = bodyText.match(/\b(\d{2}\/\d{2}\/\d{4})\b/);
    return mAny ? mAny[1] : null;
  }

  function hasPageErrorMessage() {
    const selectors = [
      '.ui-messages-error',
      '.ui-messages-warn',
      '.ui-growl-item',
      '.ui-toast-message-error',
      '.ui-toast-message-warn',
      '.alert-danger',
      '.alert-warning'
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && isVisible(el) && el.textContent.trim().length > 0) {
        return el.textContent.trim().replace(/\s+/g, ' ').slice(0, 140);
      }
    }
    return null;
  }

  function findMonthSelect(cal) {
    if (!cal) return null;
    const direct = cal.querySelector('select.ui-datepicker-month, select.p-datepicker-month');
    if (direct) return direct;
    return Array.from(cal.querySelectorAll('select')).find(s => {
      const all = Array.from(s.options).map(o => normalizeStr(o.textContent)).join(' ');
      return all.includes('set') && all.includes('dez');
    }) || null;
  }

  function findYearSelect(cal) {
    if (!cal) return null;
    const direct = cal.querySelector('select.ui-datepicker-year, select.p-datepicker-year');
    if (direct) return direct;
    return Array.from(cal.querySelectorAll('select')).find(s => {
      const all = Array.from(s.options).map(o => normalizeStr(o.textContent)).join(' ');
      return /\b20\d{2}\b/.test(all);
    }) || null;
  }

  function getCurrentCalendarMonth(cal) {
    const sel = findMonthSelect(cal);
    if (sel && sel.selectedIndex >= 0) {
      const opt = sel.options[sel.selectedIndex];
      const txt = normalizeStr(opt.textContent);
      for (let i = 0; i < MONTH_PREFIXES.length; i++) {
        if (txt.startsWith(MONTH_PREFIXES[i])) return i;
      }
      const num = parseInt(opt.value, 10);
      if (!Number.isNaN(num) && num >= 0 && num <= 11) return num;
    }
    const titleEl = cal ? cal.querySelector('.ui-datepicker-month, .p-datepicker-month') : null;
    if (titleEl) {
      const txt = normalizeStr(titleEl.textContent);
      for (let i = 0; i < MONTH_PREFIXES.length; i++) {
        if (txt.startsWith(MONTH_PREFIXES[i])) return i;
      }
    }
    return -1;
  }

  function getCurrentCalendarYear(cal) {
    const sel = findYearSelect(cal);
    if (sel && sel.selectedIndex >= 0) {
      const opt = sel.options[sel.selectedIndex];
      const num = parseInt(opt.textContent.trim() || opt.value, 10);
      if (!Number.isNaN(num)) return num;
    }
    const titleEl = cal ? cal.querySelector('.ui-datepicker-year, .p-datepicker-year') : null;
    if (titleEl) {
      const num = parseInt(titleEl.textContent.trim(), 10);
      if (!Number.isNaN(num)) return num;
    }
    return -1;
  }

  async function navigateCalendarTo(targetMonthIdx, targetYear) {
    let cal = getCalendarRoot();
    if (!cal) throw new Error('Calendário não encontrado na página.');

    const curYear = getCurrentCalendarYear(cal);
    if (curYear !== -1 && curYear !== targetYear) {
      const yearSel = findYearSelect(cal);
      if (yearSel) {
        const yOpt = Array.from(yearSel.options).find(
          o => o.textContent.trim() === String(targetYear) || o.value === String(targetYear)
        );
        if (yOpt) {
          yearSel.value = yOpt.value;
          yearSel.dispatchEvent(new Event('change', { bubbles: true }));
          await delay(450);
          await waitForIdle();
        }
      }
    }

    cal = getCalendarRoot();
    let curMonth = getCurrentCalendarMonth(cal);
    if (curMonth !== targetMonthIdx) {
      const monthSel = findMonthSelect(cal);
      if (monthSel) {
        const prefix = MONTH_PREFIXES[targetMonthIdx];
        const mOpt = Array.from(monthSel.options).find(o => normalizeStr(o.textContent).startsWith(prefix));
        if (mOpt) {
          monthSel.value = mOpt.value;
          monthSel.dispatchEvent(new Event('change', { bubbles: true }));
          await delay(450);
          await waitForIdle();
        }
      }
    }

    cal = getCalendarRoot();
    curMonth = getCurrentCalendarMonth(cal);
    if (curMonth !== targetMonthIdx && window.jQuery) {
      const monthSel = findMonthSelect(cal);
      if (monthSel) {
        const prefix = MONTH_PREFIXES[targetMonthIdx];
        const mOpt = Array.from(monthSel.options).find(o => normalizeStr(o.textContent).startsWith(prefix));
        if (mOpt) {
          window.jQuery(monthSel).val(mOpt.value).trigger('change');
          await delay(450);
          await waitForIdle();
        }
      }
    }

    let guard = 0;
    while (guard < 14) {
      cal = getCalendarRoot();
      curMonth = getCurrentCalendarMonth(cal);
      if (curMonth === targetMonthIdx || curMonth === -1) break;
      const goPrev = curMonth > targetMonthIdx;
      const arrow = cal.querySelector(goPrev ? '.ui-datepicker-prev, .p-datepicker-prev' : '.ui-datepicker-next, .p-datepicker-next');
      if (!arrow) break;
      arrow.click();
      await delay(450);
      await waitForIdle();
      guard++;
    }

    cal = getCalendarRoot();
    if (getCurrentCalendarMonth(cal) !== targetMonthIdx) {
      throw new Error(`Não foi possível navegar o calendário para o mês ${targetMonthIdx + 1}.`);
    }
  }

  function findDayCell(cal, dayNum) {
    if (!cal) return null;
    const tds = Array.from(cal.querySelectorAll('table tbody td'));
    for (const td of tds) {
      if (td.classList.contains('ui-datepicker-other-month') || td.classList.contains('p-datepicker-other-month')) continue;
      const inner = td.querySelector('a, span') || td;
      const raw = (inner.textContent || '').trim();
      const m = raw.match(/^\D*(\d{1,2})\D*$/);
      if (m && parseInt(m[1], 10) === dayNum) return td;
    }
    return null;
  }

  function isDayCellDisabled(td) {
    if (!td) return true;
    const checkDisabledClasses = (el) => {
      if (!el) return false;
      return (
        el.classList.contains('ui-datepicker-unselectable') ||
        el.classList.contains('ui-state-disabled') ||
        el.classList.contains('p-disabled') ||
        el.classList.contains('disabled') ||
        el.hasAttribute('disabled') ||
        el.getAttribute('aria-disabled') === 'true'
      );
    };
    if (checkDisabledClasses(td)) return true;
    const inner = td.querySelector('a, button, span');
    if (inner && checkDisabledClasses(inner)) return true;
    const style = window.getComputedStyle(inner || td);
    if (style && style.pointerEvents === 'none') return true;
    return false;
  }

  function setTextareaValue(textarea, text) {
    textarea.scrollIntoView({ behavior: 'instant', block: 'center' });
    textarea.focus();
    const protoSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
    if (protoSetter) {
      protoSetter.call(textarea, text);
    } else {
      textarea.value = text;
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('keyup', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    if (window.jQuery) {
      try {
        window.jQuery(textarea).trigger('input').trigger('keyup').trigger('change');
      } catch (_) {}
    }
    textarea.blur();
  }

  function advanceAfterCurrent(queue, curEntry) {
    const idx = queue.findIndex(e => e.date === curEntry.date);
    const nextIdx = findNextPendingIndex(queue, idx + 1);
    if (state.stepOne) {
      if (nextIdx !== -1) state.currentIndex = nextIdx;
      state.running = false;
      state.stepOne = false;
      state.phase = 'idle';
      state.activeDate = null;
      addLog(`🎯 Teste de 1 dia concluído (${curEntry.date})!`);
      return false;
    }
    if (nextIdx === -1) {
      state.running = false;
      state.phase = 'idle';
      state.activeDate = null;
      addLog('🎉 Concluído! Todos os dias da fila foram lançados.');
      return false;
    }
    state.currentIndex = nextIdx;
    state.phase = 'select_date';
    state.activeDate = null;
    saveState();
    return true;
  }

  async function runStep() {
    if (busyLock || !state.running) return;
    busyLock = true;

    try {
      const screen = detectScreen();
      const queue = getQueue();
      clampIndex(queue);

      if (screen === 'CALENDAR_SCREEN' && state.phase === 'saving' && state.activeDate) {
        const finishedDate = state.activeDate;
        state.doneDates[finishedDate] = true;
        delete state.skippedDates[finishedDate];
        addLog(`✅ Salvo no SIGP: ${finishedDate}`);
        const finishedEntry = queue.find(e => e.date === finishedDate) || { date: finishedDate };
        const shouldContinue = advanceAfterCurrent(queue, finishedEntry);
        renderPanel();
        if (!shouldContinue) {
          busyLock = false;
          return;
        }
        await delay(state.settings.delayMs);
      }

      if (!state.running) {
        busyLock = false;
        return;
      }

      let idx = state.currentIndex;
      if (state.doneDates[queue[idx]?.date] || state.skippedDates[queue[idx]?.date]) {
        idx = findNextPendingIndex(queue, idx);
        if (idx === -1) idx = findNextPendingIndex(queue, 0);
        if (idx === -1) {
          state.running = false;
          state.stepOne = false;
          state.phase = 'idle';
          addLog('🎉 Todos os dias da fila já estão concluídos!');
          busyLock = false;
          return;
        }
        state.currentIndex = idx;
        saveState();
        renderPanel();
      }

      const entry = queue[state.currentIndex];
      if (!entry) {
        state.running = false;
        busyLock = false;
        return;
      }

      if (screen === 'CALENDAR_SCREEN') {
        await waitForIdle();
        const [ddStr, mmStr, yyyyStr] = entry.date.split('/');
        const dayNum = parseInt(ddStr, 10);
        const monthIdx = parseInt(mmStr, 10) - 1;
        const yearNum = parseInt(yyyyStr, 10);

        addLog(`📅 Selecionando ${entry.date} (${entry.weekday})...`);
        await navigateCalendarTo(monthIdx, yearNum);
        await delay(250);

        const cal = getCalendarRoot();
        const td = findDayCell(cal, dayNum);

        if (!td || isDayCellDisabled(td)) {
          if (entry.optional) {
            state.skippedDates[entry.date] = 'Dia opcional não habilitado no calendário';
            addLog(`⏭️ ${entry.date} pulado (não habilitado no SIGP).`);
            const cont = advanceAfterCurrent(queue, entry);
            renderPanel();
            busyLock = false;
            if (cont) scheduleNext(400);
            return;
          } else {
            state.running = false;
            state.stepOne = false;
            state.phase = 'idle';
            addLog(`⚠️ Dia ${entry.date} bloqueado no calendário. Use "Pular Dia" se for feriado/recesso.`);
            busyLock = false;
            return;
          }
        }

        const clickable = td.querySelector('a, button, span') || td;
        clickable.scrollIntoView({ behavior: 'instant', block: 'center' });
        clickable.click();
        await delay(state.settings.delayMs);
        await waitForIdle();

        const pageErr = hasPageErrorMessage();
        if (entry.optional && pageErr) {
          state.skippedDates[entry.date] = pageErr;
          addLog(`⏭️ ${entry.date} pulado (${pageErr}).`);
          const cont = advanceAfterCurrent(queue, entry);
          renderPanel();
          busyLock = false;
          if (cont) scheduleNext(400);
          return;
        }

        const acessarBtn = findButtonByText('Acessar');
        if (!acessarBtn) throw new Error('Botão "Acessar" não encontrado.');

        state.phase = 'awaiting_form';
        state.activeDate = entry.date;
        saveState();

        acessarBtn.scrollIntoView({ behavior: 'instant', block: 'center' });
        addLog(`➡️ Clicando em "Acessar" para ${entry.date}...`);
        acessarBtn.click();

        await delay(4200);
        await waitForIdle();
        if (detectScreen() === 'CALENDAR_SCREEN' && state.running && state.phase === 'awaiting_form') {
          const errAfter = hasPageErrorMessage();
          if (entry.optional) {
            state.skippedDates[entry.date] = errAfter || 'Dia opcional não abriu formulário';
            state.phase = 'select_date';
            state.activeDate = null;
            addLog(`⏭️ ${entry.date} pulado (${state.skippedDates[entry.date]}).`);
            const cont = advanceAfterCurrent(queue, entry);
            renderPanel();
            busyLock = false;
            if (cont) scheduleNext(400);
            return;
          } else {
            state.running = false;
            state.stepOne = false;
            state.phase = 'idle';
            addLog(`⚠️ Tela não avançou após Acessar (${errAfter || 'verifique o dia'}).`);
          }
        }
      } else if (screen === 'FORM_SCREEN') {
        await waitForIdle();
        const pageDate = extractFormScreenDate();
        const expectedDate = state.activeDate || entry.date;

        if (pageDate !== expectedDate) {
          if (entry.optional && entry.date === expectedDate) {
            state.skippedDates[entry.date] = `SIGP abriu ${pageDate || 'outra data'} em vez de ${expectedDate}`;
            state.phase = 'select_date';
            state.activeDate = null;
            addLog(`⏭️ ${entry.date} pulado com segurança (abriu ${pageDate}). Voltando...`);
            advanceAfterCurrent(queue, entry);
            const voltarBtn = findButtonByText('Voltar');
            if (voltarBtn) voltarBtn.click();
            busyLock = false;
            return;
          }

          state.running = false;
          state.stepOne = false;
          state.phase = 'idle';
          addLog(`🛑 Segurança: tela aberta (${pageDate || '?'}) difere da esperada (${expectedDate}). Pausado.`);
          busyLock = false;
          return;
        }

        const textarea = findActivityTextarea();
        if (!textarea) throw new Error('Campo de texto de atividades não encontrado.');

        const existingText = (textarea.value || '').trim();
        const newText = formatEntryText(entry);

        if (state.settings.skipIfFilled && existingText.length > 0) {
          state.doneDates[entry.date] = true;
          addLog(`⏭️ ${entry.date} já preenchido. Mantendo intacto e voltando...`);
          advanceAfterCurrent(queue, entry);
          const voltarBtn = findButtonByText('Voltar');
          if (voltarBtn) {
            voltarBtn.scrollIntoView({ behavior: 'instant', block: 'center' });
            voltarBtn.click();
          }
          busyLock = false;
          return;
        }

        addLog(`✍️ Preenchendo aula de ${entry.date}...`);
        setTextareaValue(textarea, newText);
        await delay(state.settings.delayMs);

        const salvarBtn = findButtonByText('Salvar');
        if (!salvarBtn) throw new Error('Botão "Salvar" não encontrado.');

        state.phase = 'saving';
        state.activeDate = entry.date;
        saveState();

        salvarBtn.scrollIntoView({ behavior: 'instant', block: 'center' });
        addLog(`💾 Clicando em "Salvar" (${entry.date})...`);
        salvarBtn.click();

        await delay(6500);
        await waitForIdle();
        if (detectScreen() === 'FORM_SCREEN' && state.running && state.phase === 'saving') {
          const errMsg = hasPageErrorMessage();
          state.running = false;
          state.stepOne = false;
          state.phase = 'idle';
          addLog(`⚠️ Permaneceu na tela após Salvar (${errMsg || 'verifique avisos na página'}).`);
        }
      } else {
        state.running = false;
        state.stepOne = false;
        state.phase = 'idle';
        addLog('ℹ️ Abra a tela de Frequência (calendário "Informe uma Data:") para iniciar.');
      }
    } catch (err) {
      state.running = false;
      state.stepOne = false;
      state.phase = 'idle';
      addLog(`❌ Erro: ${err && err.message ? err.message : String(err)}`);
    } finally {
      busyLock = false;
      renderPanel();
    }
  }

  function scheduleNext(ms = 500) {
    if (loopTimer) clearTimeout(loopTimer);
    loopTimer = setTimeout(() => {
      if (state.running) runStep();
    }, ms);
  }

  // --- UI Panel ---

  let panelEl = null;
  let importOpen = false;

  function checkExampleGuard() {
    if (!dataset.isExample) return true;
    return window.confirm(
      'ATENÇÃO: A extensão ainda está carregada com os DADOS FICTÍCIOS DE EXEMPLO.\n\n' +
      'Para carregar suas próprias aulas, clique em "📂 Importar Diário (.txt / .json)".\n\n' +
      'Deseja executar mesmo assim com os dados de exemplo?'
    );
  }

  function buildPanel() {
    if (document.getElementById('sigp-auto-panel')) {
      panelEl = document.getElementById('sigp-auto-panel');
      return;
    }

    panelEl = document.createElement('div');
    panelEl.id = 'sigp-auto-panel';
    if (state.minimized) panelEl.classList.add('sigp-minimized');
    if (state.pos && typeof state.pos.top === 'number' && typeof state.pos.right === 'number') {
      panelEl.style.top = `${Math.max(8, state.pos.top)}px`;
      panelEl.style.right = `${Math.max(8, state.pos.right)}px`;
    }

    panelEl.innerHTML = `
      <div class="sigp-header" id="sigp-drag-handle">
        <div class="sigp-title-wrap">
          <span class="sigp-title">📚 SIGP Diário Automático</span>
          <span class="sigp-subtitle" id="sigp-dataset-label"></span>
        </div>
        <button type="button" class="sigp-min-btn" id="sigp-btn-min" title="Minimizar / Expandir">—</button>
      </div>
      <div class="sigp-body">
        <div class="sigp-example-banner" id="sigp-example-banner" style="display:none;">
          ⚠️ <strong>Modo Exemplo:</strong> importe seu arquivo <code>.txt</code> antes de lançar em produção.
        </div>

        <div class="sigp-status-box">
          <span class="sigp-status-badge sigp-badge-paused" id="sigp-badge">Pausado</span>
          <div id="sigp-current-label" style="font-weight:600; font-size:12.5px;"></div>
          <div class="sigp-progress-wrap">
            <div class="sigp-progress-bar" id="sigp-prog-bar" style="width:0%"></div>
          </div>
          <div class="sigp-stats">
            <span id="sigp-stat-done">0 concluídos</span>
            <span id="sigp-stat-rem">0 restantes</span>
          </div>
        </div>

        <div class="sigp-btn-grid">
          <button type="button" class="sigp-btn sigp-btn-import" id="sigp-btn-toggle-import">📂 Importar Diário (.txt / .json)</button>
        </div>

        <div class="sigp-import-drawer" id="sigp-import-drawer" style="display:none;">
          <input type="file" accept=".txt,.json" id="sigp-file-input" class="sigp-input" />
          <textarea id="sigp-import-ta" class="sigp-import-textarea" placeholder="Ou cole aqui o texto do diário seguindo o modelo do PREENCHIMENTO.md..."></textarea>
          <div style="display:flex; gap:6px;">
            <button type="button" class="sigp-btn sigp-btn-primary" id="sigp-btn-apply-import" style="flex:1; padding:6px;">Carregar Texto</button>
            <button type="button" class="sigp-btn sigp-btn-secondary" id="sigp-btn-clear-custom" style="padding:6px; font-size:11px;">Restaurar Padrão</button>
          </div>
        </div>

        <div class="sigp-btn-grid">
          <button type="button" class="sigp-btn sigp-btn-primary" id="sigp-btn-start">▶️ Iniciar Automação</button>
          <button type="button" class="sigp-btn sigp-btn-stop" id="sigp-btn-pause" style="display:none;">⏸️ Pausar Agora</button>
          <button type="button" class="sigp-btn sigp-btn-secondary" id="sigp-btn-step">🧪 Testar 1 Dia</button>
          <button type="button" class="sigp-btn sigp-btn-warn" id="sigp-btn-skip">⏭️ Pular Dia</button>
        </div>

        <div class="sigp-field">
          <label for="sigp-select-date">Fila de datas (escolha de onde começar):</label>
          <select class="sigp-select" id="sigp-select-date"></select>
        </div>

        <div class="sigp-field">
          <label for="sigp-select-format">Formato do texto na caixa de atividades:</label>
          <select class="sigp-select" id="sigp-select-format">
            <option value="com_traco">Com traço (- Matéria: Código — Conteúdo)</option>
            <option value="sem_traco">Sem traço (Matéria: Código — Conteúdo)</option>
            <option value="com_data">Com cabeçalho da data + aulas</option>
          </select>
        </div>

        <div class="sigp-field">
          <label>Prévia do dia selecionado:</label>
          <div class="sigp-preview" id="sigp-preview-box"></div>
        </div>

        <label class="sigp-check-row">
          <input type="checkbox" id="sigp-chk-skip-filled" />
          <span>Pular dias que já tenham texto salvo na caixa</span>
        </label>

        <label class="sigp-check-row">
          <input type="checkbox" id="sigp-chk-up-to-today" />
          <span>Lançar somente até a data de hoje</span>
        </label>

        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <select class="sigp-select" id="sigp-select-speed" style="width:62%;">
            <option value="650">Velocidade: Normal (Seguro)</option>
            <option value="400">Velocidade: Rápida</option>
            <option value="1100">Velocidade: Lenta</option>
          </select>
          <button type="button" class="sigp-btn sigp-btn-secondary" id="sigp-btn-reset" style="width:38%; font-size:11px; padding:6px;">🔄 Zerar</button>
        </div>

        <div class="sigp-log" id="sigp-log-box"></div>
      </div>
    `;

    document.body.appendChild(panelEl);
    bindPanelEvents();
    renderPanel();
  }

  function applyImportedText(rawText, sourceLabel) {
    const parsedEntries = parseDiarioText(rawText);
    const customPayload = {
      isExample: false,
      label: sourceLabel || `Diário Importado (${parsedEntries.length} datas)`,
      entries: parsedEntries
    };
    window.localStorage.setItem(CUSTOM_DATA_KEY, JSON.stringify(customPayload));
    dataset = loadDataset();
    state.currentIndex = 0;
    state.doneDates = {};
    state.skippedDates = {};
    state.phase = 'idle';
    state.activeDate = null;
    importOpen = false;
    document.getElementById('sigp-import-drawer').style.display = 'none';
    addLog(`📂 Carregadas ${parsedEntries.length} datas (${parsedEntries[0].date} a ${parsedEntries[parsedEntries.length - 1].date}).`);
  }

  function bindPanelEvents() {
    const minBtn = document.getElementById('sigp-btn-min');
    const toggleImportBtn = document.getElementById('sigp-btn-toggle-import');
    const importDrawer = document.getElementById('sigp-import-drawer');
    const fileInput = document.getElementById('sigp-file-input');
    const importTa = document.getElementById('sigp-import-ta');
    const applyImportBtn = document.getElementById('sigp-btn-apply-import');
    const clearCustomBtn = document.getElementById('sigp-btn-clear-custom');
    const startBtn = document.getElementById('sigp-btn-start');
    const pauseBtn = document.getElementById('sigp-btn-pause');
    const stepBtn = document.getElementById('sigp-btn-step');
    const skipBtn = document.getElementById('sigp-btn-skip');
    const resetBtn = document.getElementById('sigp-btn-reset');
    const dateSel = document.getElementById('sigp-select-date');
    const fmtSel = document.getElementById('sigp-select-format');
    const speedSel = document.getElementById('sigp-select-speed');
    const chkSkip = document.getElementById('sigp-chk-skip-filled');
    const chkToday = document.getElementById('sigp-chk-up-to-today');
    const dragHandle = document.getElementById('sigp-drag-handle');

    minBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.minimized = !state.minimized;
      panelEl.classList.toggle('sigp-minimized', state.minimized);
      saveState();
      renderPanel();
    });

    toggleImportBtn.addEventListener('click', () => {
      importOpen = !importOpen;
      importDrawer.style.display = importOpen ? 'flex' : 'none';
    });

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          applyImportedText(String(reader.result || ''), file.name);
        } catch (err) {
          addLog(`❌ Falha ao ler arquivo: ${err.message}`);
        }
      };
      reader.readAsText(file, 'UTF-8');
    });

    applyImportBtn.addEventListener('click', () => {
      try {
        applyImportedText(importTa.value, 'Texto colado no painel');
        importTa.value = '';
      } catch (err) {
        addLog(`❌ Formato inválido: ${err.message}`);
      }
    });

    clearCustomBtn.addEventListener('click', () => {
      window.localStorage.removeItem(CUSTOM_DATA_KEY);
      dataset = loadDataset();
      state.currentIndex = 0;
      state.doneDates = {};
      state.skippedDates = {};
      importOpen = false;
      importDrawer.style.display = 'none';
      addLog('🔄 Restaurados os dados padrão da extensão.');
    });

    startBtn.addEventListener('click', () => {
      const screen = detectScreen();
      if (screen === 'OTHER_SCREEN') {
        addLog('⚠️ Abra primeiro a tela do calendário ("Informe uma Data:").');
        return;
      }
      if (!checkExampleGuard()) return;
      state.running = true;
      state.stepOne = false;
      if (screen === 'CALENDAR_SCREEN') {
        state.phase = 'select_date';
        state.activeDate = null;
      } else if (screen === 'FORM_SCREEN') {
        const opened = extractFormScreenDate();
        const matchIdx = getQueue().findIndex(e => e.date === opened);
        if (matchIdx !== -1) {
          state.currentIndex = matchIdx;
          state.activeDate = opened;
          state.phase = 'awaiting_form';
        }
      }
      addLog('▶️ Automação iniciada!');
      scheduleNext(150);
    });

    pauseBtn.addEventListener('click', () => {
      state.running = false;
      state.stepOne = false;
      state.phase = 'idle';
      if (loopTimer) clearTimeout(loopTimer);
      addLog('⏸️ Automação pausada.');
    });

    stepBtn.addEventListener('click', () => {
      const screen = detectScreen();
      if (screen === 'OTHER_SCREEN') {
        addLog('⚠️ Abra primeiro a tela do calendário ("Informe uma Data:").');
        return;
      }
      if (!checkExampleGuard()) return;
      state.running = true;
      state.stepOne = true;
      if (screen === 'CALENDAR_SCREEN') {
        state.phase = 'select_date';
        state.activeDate = null;
      } else if (screen === 'FORM_SCREEN') {
        const opened = extractFormScreenDate();
        const matchIdx = getQueue().findIndex(e => e.date === opened);
        if (matchIdx !== -1) {
          state.currentIndex = matchIdx;
          state.activeDate = opened;
          state.phase = 'awaiting_form';
        }
      }
      addLog('🧪 Executando teste de 1 dia...');
      scheduleNext(150);
    });

    skipBtn.addEventListener('click', () => {
      const queue = getQueue();
      clampIndex(queue);
      const cur = queue[state.currentIndex];
      if (!cur) return;
      state.skippedDates[cur.date] = 'Pulado manualmente';
      const nextIdx = findNextPendingIndex(queue, state.currentIndex + 1);
      if (nextIdx !== -1) state.currentIndex = nextIdx;
      addLog(`⏭️ Dia ${cur.date} marcado como pulado.`);
    });

    resetBtn.addEventListener('click', () => {
      if (!window.confirm('Deseja zerar o marcador de progresso da extensão? (Não apaga dados já salvos no SIGP.)')) {
        return;
      }
      const keepSettings = state.settings;
      state = defaultState();
      state.settings = keepSettings;
      saveState();
      addLog('🔄 Progresso reiniciado.');
    });

    dateSel.addEventListener('change', () => {
      const idx = parseInt(dateSel.value, 10);
      if (!Number.isNaN(idx)) {
        const chosen = getQueue()[idx];
        if (chosen) {
          delete state.doneDates[chosen.date];
          delete state.skippedDates[chosen.date];
        }
        state.currentIndex = idx;
        state.phase = 'idle';
        state.activeDate = null;
        saveState();
        renderPanel();
      }
    });

    fmtSel.addEventListener('change', () => {
      state.settings.format = fmtSel.value;
      saveState();
      renderPanel();
    });

    speedSel.addEventListener('change', () => {
      state.settings.delayMs = parseInt(speedSel.value, 10) || 650;
      saveState();
    });

    chkSkip.addEventListener('change', () => {
      state.settings.skipIfFilled = chkSkip.checked;
      saveState();
    });

    chkToday.addEventListener('change', () => {
      state.settings.onlyUpToToday = chkToday.checked;
      clampIndex(getQueue());
      saveState();
      renderPanel();
    });

    let dragging = false;
    let startX = 0, startY = 0, origTop = 0, origRight = 0;

    dragHandle.addEventListener('mousedown', (e) => {
      if (e.target === minBtn) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = panelEl.getBoundingClientRect();
      origTop = rect.top;
      origRight = window.innerWidth - rect.right;
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const newTop = Math.max(6, Math.min(window.innerHeight - 60, origTop + (e.clientY - startY)));
      const newRight = Math.max(6, Math.min(window.innerWidth - 280, origRight - (e.clientX - startX)));
      panelEl.style.top = `${newTop}px`;
      panelEl.style.right = `${newRight}px`;
      state.pos = { top: newTop, right: newRight };
    });

    window.addEventListener('mouseup', () => {
      if (dragging) {
        dragging = false;
        saveState();
      }
    });
  }

  function renderPanel() {
    if (!panelEl) return;

    const queue = getQueue();
    clampIndex(queue);
    const cur = queue[state.currentIndex];

    const doneCount = queue.filter(e => state.doneDates[e.date]).length;
    const skipCount = queue.filter(e => state.skippedDates[e.date]).length;
    const processed = doneCount + skipCount;
    const total = queue.length;
    const pct = total ? Math.round((processed / total) * 100) : 0;

    document.getElementById('sigp-dataset-label').textContent = dataset.label;
    document.getElementById('sigp-example-banner').style.display = dataset.isExample ? 'block' : 'none';
    document.getElementById('sigp-btn-min').textContent = state.minimized ? '+' : '—';

    const badge = document.getElementById('sigp-badge');
    const startBtn = document.getElementById('sigp-btn-start');
    const pauseBtn = document.getElementById('sigp-btn-pause');
    const stepBtn = document.getElementById('sigp-btn-step');
    const skipBtn = document.getElementById('sigp-btn-skip');
    const dateSel = document.getElementById('sigp-select-date');

    if (state.running) {
      badge.className = 'sigp-status-badge sigp-badge-running';
      badge.textContent = state.stepOne ? 'Testando 1 Dia...' : 'Em Execução';
      startBtn.style.display = 'none';
      pauseBtn.style.display = 'flex';
      stepBtn.disabled = true;
      skipBtn.disabled = true;
      dateSel.disabled = true;
    } else if (processed >= total && total > 0) {
      badge.className = 'sigp-status-badge sigp-badge-done';
      badge.textContent = 'Concluído!';
      startBtn.style.display = 'flex';
      pauseBtn.style.display = 'none';
      stepBtn.disabled = false;
      skipBtn.disabled = false;
      dateSel.disabled = false;
    } else {
      badge.className = 'sigp-status-badge sigp-badge-paused';
      badge.textContent = 'Pronto / Pausado';
      startBtn.style.display = 'flex';
      pauseBtn.style.display = 'none';
      stepBtn.disabled = false;
      skipBtn.disabled = false;
      dateSel.disabled = false;
    }

    document.getElementById('sigp-current-label').textContent = cur
      ? `Próximo: ${cur.date} (${cur.weekday})${cur.optional ? ' [Opcional]' : ''}`
      : 'Nenhum dia pendente';
    document.getElementById('sigp-prog-bar').style.width = `${pct}%`;
    document.getElementById('sigp-stat-done').textContent = `${doneCount} salvos${skipCount ? ` · ${skipCount} pulados` : ''}`;
    document.getElementById('sigp-stat-rem').textContent = `${Math.max(0, total - processed)} restantes (de ${total})`;

    dateSel.innerHTML = '';
    queue.forEach((item, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      const icon = state.doneDates[item.date] ? '✅ ' : state.skippedDates[item.date] ? '⏭️ ' : '⏳ ';
      const optTag = item.optional ? ' (se habilitado)' : '';
      opt.textContent = `${icon}${item.date} — ${item.weekday}${optTag}`;
      if (idx === state.currentIndex) opt.selected = true;
      dateSel.appendChild(opt);
    });

    document.getElementById('sigp-select-format').value = state.settings.format || 'com_traco';
    document.getElementById('sigp-select-speed').value = String(state.settings.delayMs || 650);
    document.getElementById('sigp-chk-skip-filled').checked = Boolean(state.settings.skipIfFilled);
    document.getElementById('sigp-chk-up-to-today').checked = Boolean(state.settings.onlyUpToToday);
    document.getElementById('sigp-preview-box').textContent = cur ? formatEntryText(cur) : '';

    const logBox = document.getElementById('sigp-log-box');
    logBox.innerHTML = '';
    (state.logs || []).slice(-18).forEach(line => {
      const div = document.createElement('div');
      div.className = 'sigp-log-line';
      div.textContent = line;
      logBox.appendChild(div);
    });
    logBox.scrollTop = logBox.scrollHeight;
  }

  function init() {
    if (!document.body) {
      setTimeout(init, 150);
      return;
    }
    buildPanel();
    if (state.running) scheduleNext(650);
  }

  init();
})();
