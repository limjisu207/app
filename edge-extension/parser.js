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

if (typeof module !== 'undefined') module.exports = { parseSurveyMd };
