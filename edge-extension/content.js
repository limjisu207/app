// 구글 폼 편집 화면에서 질문을 자동으로 입력합니다. (구글 폼 한국어 화면 기준)
(() => {
  if (window.__mdFormFiller) return;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeout = 6000, step = 80) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }
  const visible = (el) => !!el && el.getClientRects().length > 0;

  // ---------- 진행 표시 ----------
  let banner;
  function status(text, color) {
    if (!banner) {
      banner = document.createElement('div');
      banner.style.cssText =
        'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:320px;padding:12px 16px;' +
        'border-radius:12px;color:#fff;font:14px/1.5 "Malgun Gothic",sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)';
      document.body.appendChild(banner);
    }
    banner.style.background = color || '#0e7c86';
    banner.textContent = text;
  }

  // ---------- 저수준 도우미 ----------
  // 구글 폼의 메뉴·드롭다운은 '마우스를 올린 뒤 누르기'까지 흉내 내야 반응합니다.
  // 실제 마우스처럼 '그 위치에서 가장 위에 있는 요소'에 이벤트를 보냅니다.
  // (드롭다운은 바깥 요소에 보낸 클릭에는 반응하지 않을 때가 있음)
  async function realClick(el) {
    let r = el.getBoundingClientRect();
    if (r.height > 0 && (r.top < 0 || r.bottom > innerHeight)) {
      el.scrollIntoView({ block: 'center' });
      await sleep(200);
      r = el.getBoundingClientRect();
    }
    const o = { bubbles: true, cancelable: true, view: window, button: 0,
                clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
    const hit = document.elementFromPoint(o.clientX, o.clientY);
    const t = hit && el.contains(hit) ? hit : el;
    t.dispatchEvent(new MouseEvent('mouseover', o));
    t.dispatchEvent(new MouseEvent('mouseenter', { ...o, bubbles: false }));
    await sleep(120);
    t.dispatchEvent(new PointerEvent('pointerdown', o));
    t.dispatchEvent(new MouseEvent('mousedown', o));
    await sleep(60);
    t.dispatchEvent(new PointerEvent('pointerup', o));
    t.dispatchEvent(new MouseEvent('mouseup', o));
    t.dispatchEvent(new MouseEvent('click', o));
  }

  function setText(el, text) {
    el.focus();
    if (document.activeElement !== el) throw new Error('입력칸에 포커스를 줄 수 없었어요. (화면에 보이지 않는 칸)');
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') el.select();
    else document.execCommand('selectAll');
    document.execCommand('insertText', false, text);
    const now = el.value !== undefined ? el.value : el.textContent;
    if (now.trim() !== text.trim()) {               // 보정
      if (el.value !== undefined) {
        const proto = el.tagName === 'INPUT' ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
      } else {
        el.textContent = text;
      }
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur(); // 구글 폼은 칸에서 포커스가 빠질 때 값을 저장하는 경우가 있음
  }

  // 보기 입력칸에 여러 줄을 붙여넣으면 구글 폼이 줄마다 보기를 하나씩 만듭니다.
  function pasteLines(inputEl, lines) {
    inputEl.focus();
    inputEl.select();
    const dt = new DataTransfer();
    dt.setData('text/plain', lines.join('\n'));
    inputEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }

  // ---------- 폼 구조 ----------
  const questionCards = () =>
    [...document.querySelectorAll('[data-item-id]')].filter((c) => c.getAttribute('data-item-id') !== '-1');
  const titleBox = (card) => card.querySelector('[role="textbox"][contenteditable="true"]');
  // 비어 있는 질문의 안내 문구("제목 없는 질문")도 빈 제목으로 취급
  const cardTitle = (card) => {
    const t = (titleBox(card)?.textContent || '').trim();
    return t === '제목 없는 질문' ? '' : t;
  };
  const optionInputs = (card) => [...card.querySelectorAll('input[aria-label="옵션 값"]')];
  // 같은 라벨이 여러 개일 수 있어서(숨은 칸 포함) 화면에 보이는 것을 우선 고릅니다.
  const byLabel = (root, label) => {
    const all = [...root.querySelectorAll(`[aria-label="${label}"]`)];
    return all.find(visible) || all[0] || null;
  };
  const visibleIn = (card, selector) => () => {
    const el = [...card.querySelectorAll(selector)].find(visible);
    return el || null;
  };

  async function addQuestion() {
    const before = questionCards().length;
    const btn = document.querySelector('[role="button"][aria-label="질문 추가"]');
    if (!btn) throw new Error('"질문 추가" 버튼을 찾지 못했어요. 구글 폼 편집 화면인지 확인해 주세요.');
    await realClick(btn);
    const card = await waitFor(() => {
      const cs = questionCards();
      return cs.length > before ? cs[cs.length - 1] : null;
    });
    if (!card) throw new Error('새 질문 칸이 생기지 않았어요.');
    await sleep(300);
    return card;
  }

  // 질문 칸을 '선택된 상태'로 만듭니다. (선택된 칸에서만 유형 상자·메뉴가 보입니다)
  async function activate(card) {
    const tb = titleBox(card);
    tb.focus();
    await realClick(tb);
    await sleep(300);
  }

  // 드롭다운(listbox)을 열고, 그 안에서 라벨이 같은 항목을 고릅니다.
  // 드롭다운은 천천히 펼쳐지므로, 펼쳐지는 중(높이 0)인 항목을 누르면 아무 일도 일어나지 않습니다.
  // → 완전히 펼쳐질 때까지 기다린 뒤 누르고, 선택이 실제로 바뀔 때까지 확인합니다.
  const hasSize = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const optionIn = (lb, label) => [...lb.querySelectorAll('[role="option"]')].find((o) => o.textContent.trim() === label);
  const isOpen = (lb, label) => {
    const o = optionIn(lb, label);
    return lb.getAttribute('aria-expanded') === 'true' && o && hasSize(o) ? o : null;
  };
  function closeDropdown(lb) {
    lb.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }
  async function pickOption(lb, label) {
    if (!optionIn(lb, label)) throw new Error(`"${label}" 항목을 찾지 못했어요.`);
    for (let attempt = 0; attempt < 3; attempt++) {
      if (selectedOf(lb) === label) { if (lb.getAttribute('aria-expanded') === 'true') closeDropdown(lb); return; }
      // 이미 펼쳐지는 중이면 다시 누르지 않음 (다시 누르면 닫힘)
      if (lb.getAttribute('aria-expanded') !== 'true') await realClick(lb);
      const opt = await waitFor(() => isOpen(lb, label), 3000);
      if (!opt) { closeDropdown(lb); await sleep(400); continue; }
      await sleep(250); // 펼침 애니메이션이 끝날 때까지
      await realClick(opt);
      if (await waitFor(() => selectedOf(lb) === label, 3000)) { await sleep(300); return; }
      if (lb.getAttribute('aria-expanded') === 'true') closeDropdown(lb);
      await sleep(400);
    }
  }
  const selectedOf = (lb) => {
    const sel = lb && [...lb.querySelectorAll('[role="option"]')].find((o) => o.getAttribute('aria-selected') === 'true');
    return sel ? sel.textContent.trim() : '';
  };

  const currentType = (card) => selectedOf(card.querySelector('[role="listbox"][aria-label="질문 유형"]'));

  // 원하는 유형이 될 때까지 확인하며 맞춥니다.
  // (구글 폼이 제목의 '1개 선택' 같은 말을 보고 유형을 자동으로 바꾸기 때문에 반복 확인)
  async function ensureType(card, label) {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (currentType(card) === label) return;
      await activate(card);
      const lb = await waitFor(visibleIn(card, '[role="listbox"][aria-label="질문 유형"]'));
      if (!lb) throw new Error('질문 유형 선택 상자를 찾지 못했어요.');
      await pickOption(lb, label);
      await sleep(800); // 구글 폼이 유형을 다시 바꾸지 않는지 잠시 지켜봄
    }
    if (currentType(card) !== label) throw new Error(`질문 유형을 "${label}"(으)로 바꾸지 못했어요.`);
  }

  // 체크박스 질문에 '최대 선택 개수' 응답 확인 규칙을 겁니다.
  async function setCheckboxMax(card, max) {
    const findLb = visibleIn(card, '[role="listbox"][aria-label="응답 확인 작업"]');
    const findItem = () =>
      [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((m) => m.textContent.includes('응답 확인') && visible(m));

    // '옵션 더보기' → '응답 확인' 켜기 (메뉴가 열리는 애니메이션 때문에 실패하면 다시 시도)
    for (let attempt = 0; attempt < 3 && !findLb(); attempt++) {
      let item = findItem();
      if (!item) {
        await activate(card);
        const more = await waitFor(visibleIn(card, '[aria-label="옵션 더보기"]'));
        if (!more) throw new Error('"옵션 더보기" 버튼을 찾지 못했어요.');
        await realClick(more);
        item = await waitFor(findItem);
        if (!item) continue;
        await sleep(500); // 메뉴가 다 열릴 때까지 대기
      }
      if (item.getAttribute('aria-checked') !== 'true') await realClick(item);
      await waitFor(findLb, 2000);
    }
    const lb = findLb();
    if (!lb) throw new Error('응답 확인 규칙 선택 상자를 찾지 못했어요.');
    for (let attempt = 0; attempt < 3 && selectedOf(lb) !== '최대 선택 개수'; attempt++) {
      await pickOption(lb, '최대 선택 개수');
    }
    if (selectedOf(lb) !== '최대 선택 개수') throw new Error('"최대 선택 개수" 규칙을 고르지 못했어요.');
    const num = await waitFor(visibleIn(card, '[aria-label="숫자"]'));
    if (!num) throw new Error('최대 개수 입력칸을 찾지 못했어요.');
    setText(num, String(max));
    await sleep(300);
    const err = byLabel(card, '맞춤 오류 텍스트');
    if (visible(err)) setText(err, `최대 ${max}개까지만 선택할 수 있어요.`);
    await sleep(400);
  }

  // 선형 배율: 범위(최저·최고)와 양 끝 라벨
  async function setScale(card, s) {
    const lo = await waitFor(visibleIn(card, '[role="listbox"][aria-label="스케일 최저 한도"]'));
    const hi = await waitFor(visibleIn(card, '[role="listbox"][aria-label="스케일 최고 한도"]'));
    if (!lo || !hi) throw new Error('선형 배율 범위 선택 상자를 찾지 못했어요.');
    if (selectedOf(lo) !== String(s.min)) await pickOption(lo, String(s.min));
    if (selectedOf(hi) !== String(s.max)) await pickOption(hi, String(s.max));
    if (selectedOf(lo) !== String(s.min) || selectedOf(hi) !== String(s.max)) throw new Error(`선형 배율 범위를 ${s.min}~${s.max}(으)로 바꾸지 못했어요.`);
    // 범위를 바꾸면 라벨 칸이 조금 뒤에 새로 그려지므로, 새 번호가 붙은 칸이 나올 때까지 기다림
    const labelInput = (prefix, n) => () =>
      [...card.querySelectorAll('input')].find((i) => (i.getAttribute('aria-label') || '').startsWith(prefix) &&
        (i.getAttribute('aria-label') || '').trim().endsWith(': ' + n) && visible(i));
    for (const [prefix, n, text] of [['스케일 하한 라벨', s.min, s.minLabel], ['스케일 상한 라벨', s.max, s.maxLabel]]) {
      if (!text) continue;
      for (let attempt = 0; attempt < 3; attempt++) {
        const el = await waitFor(labelInput(prefix, n), 4000);
        if (!el) throw new Error(`선형 배율 라벨(${n}) 입력칸을 찾지 못했어요.`);
        await realClick(el);
        setText(el, text);
        await sleep(700);
        if (labelInput(prefix, n)()?.value === text) break;
      }
      if (labelInput(prefix, n)()?.value !== text) throw new Error(`선형 배율 라벨 "${text}"을(를) 넣지 못했어요.`);
    }
  }

  // 질문 아래 설명: ⋮ → 설명 켜기 → 두 번째 글 상자에 입력
  async function setHelp(card, text) {
    const boxes = () => [...card.querySelectorAll('[role="textbox"][contenteditable="true"]')].filter(visible);
    const findItem = () =>
      [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((m) => m.textContent.trim() === '설명' && visible(m));
    for (let attempt = 0; attempt < 3 && boxes().length < 2; attempt++) {
      let item = findItem();
      if (!item) {
        await activate(card);
        const more = await waitFor(visibleIn(card, '[aria-label="옵션 더보기"]'));
        if (!more) throw new Error('"옵션 더보기" 버튼을 찾지 못했어요.');
        await realClick(more);
        item = await waitFor(findItem);
        if (!item) continue;
        await sleep(500);
      }
      if (item.getAttribute('aria-checked') !== 'true') await realClick(item);
      await waitFor(() => boxes().length >= 2, 2000);
    }
    if (boxes().length < 2) throw new Error('질문 설명 칸을 열지 못했어요.');
    for (let attempt = 0; attempt < 3; attempt++) {
      const box = boxes()[1];
      await realClick(box);
      setText(box, text);
      await sleep(700);
      if ((boxes()[1]?.textContent || '').trim()) return;
    }
    throw new Error('질문 설명을 넣지 못했어요.');
  }

  async function setRequired(card) {
    const cb = await waitFor(visibleIn(card, '[role="checkbox"][aria-label="필수"]'), 2000);
    if (cb && cb.getAttribute('aria-checked') !== 'true') await realClick(cb);
  }

  const TYPE_LABEL = { single: '객관식 질문', multi: '체크박스', short: '단답형', text: '장문형', scale: '선형 배율' };
  const typeLabel = (q) => TYPE_LABEL[q.type] || '객관식 질문';
  const hasOptions = (q) => q.type === 'single' || q.type === 'multi';

  // ---------- 메인 ----------
  async function fill(survey, opts) {
    const total = survey.questions.length;

    if (opts.setHeader) {
      // 제목을 넣으면 화면이 다시 그려질 수 있어서 칸을 매번 새로 찾습니다.
      const headerBox = (i) => [...document.querySelectorAll('[role="textbox"][contenteditable="true"]')][i];
      if (survey.title && headerBox(0)) { setText(headerBox(0), survey.title); await sleep(600); }
      if (survey.description && headerBox(1)) {
        for (let attempt = 0; attempt < 3; attempt++) {
          const d = headerBox(1);
          await realClick(d);
          setText(d, survey.description);
          await sleep(600);
          if ((headerBox(1)?.textContent || '').trim()) break;
        }
      }
    }

    const made = [];
    for (let i = 0; i < total; i++) {
      const q = survey.questions[i];
      status(`입력 중… ${i + 1} / ${total}  (입력이 끝날 때까지 화면을 건드리지 마세요)`);

      // 새 폼에 기본으로 있는 빈 질문 칸은 첫 질문에 재사용
      let card;
      const cards = questionCards();
      if (i === 0 && cards.length === 1 && cardTitle(cards[0]) === '' &&
          optionInputs(cards[0]).every((x) => !x.value || x.value === '옵션 1')) {
        card = cards[0];
        await activate(card);
      } else {
        card = await addQuestion();
      }
      made.push(card);

      setText(titleBox(card), q.title);
      await sleep(1600); // 구글 폼이 제목을 보고 유형을 자동으로 바꾸는 것(약 1초 뒤)을 기다림
      await ensureType(card, typeLabel(q));
      if (q.type === 'scale' && q.scale) await setScale(card, q.scale);
      if (q.help) await setHelp(card, q.help);

      if (hasOptions(q)) {
        const first = await waitFor(() => optionInputs(card).find(visible));
        if (!first) throw new Error(`Q${i + 1}: 보기 입력칸을 찾지 못했어요.`);
        pasteLines(first, q.options);
        await sleep(500);
        const got = optionInputs(card).filter((x) => x.value).length;
        if (got < q.options.length) throw new Error(`Q${i + 1}: 보기가 ${got}/${q.options.length}개만 입력됐어요.`);
        if (q.type === 'multi' && q.max) await setCheckboxMax(card, q.max);
      }
      if (opts.required || q.required) await setRequired(card);
      await sleep(250);
    }

    // 마지막 점검: 중간에 유형이 바뀐 질문이 없는지 확인
    status('마지막 점검 중…');
    for (let i = 0; i < made.length; i++) {
      const want = typeLabel(survey.questions[i]);
      if (currentType(made[i]) !== want) await ensureType(made[i], want);
    }
    status(`완료! 질문 ${total}개를 입력했어요. 내용을 한 번 확인해 보세요.`, '#2e7d32');
  }

  let running = false;
  async function run(survey, opts) {
    if (running) return status('이미 입력 중이에요.', '#c62828');
    running = true;
    try { await fill(survey, opts || {}); }
    catch (e) { console.error('[MD→폼]', e); status('중단됨: ' + e.message, '#c62828'); }
    finally { running = false; }
  }

  window.__mdFormFiller = { run };
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((m, _s, reply) => {
      if (m && m.type === 'MDFORM_FILL') { run(m.survey, m.opts); reply({ started: true }); }
    });
  }
})();
