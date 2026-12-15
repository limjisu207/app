// 설문지 마크다운(.md)을 구조화된 데이터로 바꿉니다.
//
// 인식하는 형식 (docs/설문지.md 기준)
//   # 제목                      → 폼 제목
//   첫 ## 앞의 일반 문장          → 폼 설명
//   ## 소제목                    → 무시
//   **Q1. 질문 내용**             → 질문 (또는 'Q1. 질문' / '1. 질문' 으로 시작하는 줄)
//   - ① 보기                    → 보기 (①, 1), 1. 같은 번호는 제거)
//   보기가 없는 질문               → 장문형(주관식)
//   제목에 '최대 N개' / '복수 선택' → 체크박스(최대 N개), 그 외는 객관식
function parseSurveyMd(md) {
  const lines = String(md).replace(/\r/g, '').replace(/^﻿/, '').split('\n');
  const survey = { title: '', description: '', questions: [] };
  let cur = null;
  let seenSection = false;
  const desc = [];

  const stripMarker = (s) =>
    s.replace(/^[①-⑳❶-❿]\s*/, '')   // ① ~ ⑳, ❶ ~ ❿
     .replace(/^\(?\d{1,2}[.)]\s+/, '')                // 1) 1. (1)
     .trim();

  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;

    if (/^#\s+/.test(t) && !survey.title) { survey.title = t.replace(/^#\s+/, '').trim(); continue; }
    if (/^#{2,}\s/.test(t)) { seenSection = true; cur = null; continue; }

    let q = t.match(/^\*\*\s*((?:Q\s*)?\d+\s*[.)]\s*.+?)\s*\*\*$/i);
    if (!q) q = t.match(/^((?:Q\s*\d+|\d+)\s*[.)]\s+.+)$/i);
    if (q && !/^[-*]\s/.test(t)) {
      cur = { title: q[1].replace(/\*\*/g, '').trim(), options: [] };
      survey.questions.push(cur);
      continue;
    }

    const opt = t.match(/^[-*]\s+(.+)$/);
    if (opt && cur) {
      const text = stripMarker(opt[1].replace(/\*\*/g, ''));
      if (text) cur.options.push(text);
      continue;
    }

    if (!seenSection && !cur && !t.startsWith('>')) desc.push(t.replace(/\*\*/g, ''));
  }

  survey.description = desc.join('\n');
  survey.questions.forEach((q) => {
    if (q.options.length === 0) {
      q.type = 'text';
    } else {
      const m = q.title.match(/최대\s*(\d+)\s*개/);
      if (m || /복수\s*선택|중복\s*선택/.test(q.title)) {
        q.type = 'multi';
        if (m) q.max = parseInt(m[1], 10);
      } else {
        q.type = 'single';
      }
    }
  });
  return survey;
}

// ---------- "■ 질문 N" 블록 형식 텍스트(.txt) ----------
// 예)
//   ■ 설문지 제목            → 다음 줄들: 폼 제목
//   ■ 설문지 설명            → 다음 줄들: 폼 설명
//   ■ 질문 1
//   [유형: 객관식 질문]  [필수: 켜기]
//   [오른쪽 아래 ⋮ → 응답 확인 → "최대 선택 개수" → 2]
//   [범위: 1 ~ 5 / 1 라벨: 매우 별로다 / 5 라벨: 매우 좋다]
//   질문:   (다음 줄들이 질문)
//   선택지: (다음 줄들이 보기, 한 줄에 하나)
//   설명 (…): (다음 줄들이 질문 설명)
//   ■ 응답 후 표시할 메시지 / [참고] … → 폼에 넣지 않음
const BLOCK_TYPES = {
  '객관식': 'single', '객관식질문': 'single',
  '체크박스': 'multi',
  '단답형': 'short',
  '장문형': 'text', '주관식': 'text',
  '선형배율': 'scale'
};

function isBlockFormat(text) {
  return /^\s*■\s*질문\s*\d+/m.test(text);
}

function parseSurveyBlocks(text) {
  const errors = [];
  const warnings = [];
  const survey = { title: '', description: '', questions: [] };
  const lines = String(text).replace(/\r/g, '').replace(/^﻿/, '').split('\n');

  // 1) ■ 제목 줄로 구역 나누기 (=== 줄은 장식이라 무시)
  const sections = [];
  let sec = null;
  for (const raw of lines) {
    const t = raw.trim();
    if (/^[=\-─━]{5,}$/.test(t)) continue;
    const head = t.match(/^■\s*(.+)$/) || t.match(/^\[(참고[^\]]*)\]/);
    if (head) { sec = { name: head[1].trim(), lines: [] }; sections.push(sec); continue; }
    if (sec) sec.lines.push(raw);
  }
  const body = (s) => s.lines.map((l) => l.trim()).filter(Boolean);

  for (const s of sections) {
    const name = s.name.replace(/\s/g, '');
    if (/^설문지?제목$|^폼제목$|^제목$/.test(name)) { survey.title = body(s).join(' '); continue; }
    if (/^설문지?설명$|^폼설명$|^설명$/.test(name)) { survey.description = body(s).join('\n'); continue; }
    if (/^응답후|확인메시지/.test(name)) {
      if (body(s).some((l) => !/^\[.*\]$/.test(l))) warnings.push('"응답 후 표시할 메시지"는 자동 입력되지 않아요. 설정 → 프레젠테이션 → 확인 메시지에 직접 넣어 주세요.');
      continue;
    }
    const qm = name.match(/^질문(\d+)/);
    if (!qm) continue; // [참고] 등은 폼에 넣지 않음
    const no = qm[1];

    const q = { title: '', options: [], type: '', required: undefined };
    let mode = '';
    const desc = [];
    let typeRaw = '';
    for (const raw of s.lines) {
      const t = raw.trim();
      if (!t) continue;
      // [설정] 줄
      if (/^\[.*\]$/.test(t)) {
        for (const m of t.matchAll(/\[([^\]]+)\]/g)) {
          const inner = m[1].trim();
          let mm;
          if ((mm = inner.match(/^유형\s*[:：]\s*(.+)$/))) typeRaw = mm[1].trim();
          // "[필수: 켜기]" 만 필수 설정으로 봄 ("[필수: 이미지 추가]" 같은 안내는 아래 이미지 처리로)
          else if ((mm = inner.match(/^필수\s*[:：]\s*(켜기|켬|끄기|끔|예|아니오|on|off|yes|no|o|x)\s*$/i))) q.required = /^(켜기|켬|예|on|yes|o)$/i.test(mm[1]);
          else if ((mm = inner.match(/최대\s*선택\s*개수\D*(\d+)/))) q.max = parseInt(mm[1], 10);
          else if (/^범위\s*[:：]/.test(inner)) {
            const r = inner.match(/범위\s*[:：]\s*(\d+)\s*[~∼-]\s*(\d+)/);
            if (r) q.scale = { min: +r[1], max: +r[2] };
            for (const lab of inner.matchAll(/(\d+)\s*라벨\s*[:：]\s*([^/\]]+)/g)) {
              q.scale = q.scale || { min: 1, max: 5 };
              if (+lab[1] === q.scale.min) q.scale.minLabel = lab[2].trim();
              if (+lab[1] === q.scale.max) q.scale.maxLabel = lab[2].trim();
            }
          } else if (/이미지/.test(inner)) {
            warnings.push(`질문 ${no}: 이미지는 자동으로 넣지 못해요. 입력이 끝난 뒤 직접 추가해 주세요.`);
          }
        }
        continue;
      }
      // 구역 이름 줄 (질문: / 선택지: / 설명 (…):)
      const label = t.match(/^(질문|선택지|보기|설명)[^:：]*[:：]\s*(.*)$/);
      if (label) {
        mode = label[1] === '보기' ? '선택지' : label[1];
        if (label[2]) (mode === '질문' ? (q.title = label[2]) : mode === '설명' ? desc.push(label[2]) : q.options.push(label[2]));
        continue;
      }
      if (mode === '질문') q.title = q.title ? q.title + ' ' + t : t;
      else if (mode === '선택지') q.options.push(t.replace(/^[-*•]\s*/, '').replace(/^[①-⑳]\s*/, ''));
      else if (mode === '설명') desc.push(t);
    }
    if (desc.length) q.help = desc.join('\n');

    if (!q.title) { errors.push(`질문 ${no}: "질문:" 아래에 질문 문장이 없어요.`); continue; }
    const key = typeRaw.replace(/\s/g, '');
    q.type = key ? BLOCK_TYPES[key] : (q.options.length ? 'single' : 'text');
    if (!q.type) { errors.push(`질문 ${no}: 유형 "${typeRaw}"은(는) 지원하지 않아요. (객관식 질문 / 체크박스 / 단답형 / 장문형 / 선형 배율)`); continue; }
    if ((q.type === 'single' || q.type === 'multi') && !q.options.length) { errors.push(`질문 ${no}: ${typeRaw} 질문인데 "선택지:"가 없어요.`); continue; }
    if (q.type === 'multi' && !q.max) { const m = q.title.match(/최대\s*(\d+)\s*개/); if (m) q.max = +m[1]; }
    if (q.type === 'multi' && q.max && q.max >= q.options.length) { warnings.push(`질문 ${no}: 최대 선택(${q.max})이 보기 수보다 작지 않아 제한 없이 만듭니다.`); delete q.max; }
    if (q.type !== 'multi') delete q.max;
    if (q.type === 'scale') {
      q.scale = q.scale || { min: 1, max: 5 };
      const { min, max } = q.scale;
      if (!(min === 0 || min === 1) || max < 2 || max > 10) { errors.push(`질문 ${no}: 선형 배율 범위는 0~1 에서 2~10 사이여야 해요. (지금 ${min} ~ ${max})`); continue; }
    }
    if (q.type !== 'single' && q.type !== 'multi') q.options = [];
    if (q.required === undefined) delete q.required;
    survey.questions.push(q);
  }
  if (!survey.questions.length && !errors.length) errors.push('질문을 찾지 못했어요. "■ 질문 1" 아래에 "질문:" 과 "선택지:" 가 있는지 확인해 주세요.');
  return { survey, errors, warnings };
}

// 텍스트 파일(.md/.txt)을 형식에 맞게 읽습니다.
function parseSurveyText(text) {
  if (isBlockFormat(text)) return parseSurveyBlocks(text);
  const s = parseSurveyMd(text);
  return {
    survey: s,
    errors: s.questions.length ? [] : ['질문을 찾지 못했어요. 지원하는 형식: ① 마크다운 "**Q1. 질문**" + "- 보기" ② "■ 질문 1" + "질문:" / "선택지:" 블록. 엑셀 양식을 쓰면 가장 쉬워요.'],
    warnings: []
  };
}

if (typeof module !== 'undefined') module.exports = { parseSurveyMd, parseSurveyBlocks, parseSurveyText };
