// 엑셀 양식 만들기 + 엑셀 내용을 설문 데이터로 바꾸기
const SurveyTemplate = (() => {
  const MAX_OPTIONS = 10;
  const TYPES = ['객관식', '체크박스', '단답형', '장문형'];
  const HEADER = ['번호', '질문', '유형', '필수', '최대 선택',
    ...Array.from({ length: MAX_OPTIONS }, (_, i) => `보기${i + 1}`)];
  const HEADER_ROW = 4; // 엑셀 4행이 머리글 (1~3행은 제목·설명)

  // 양식에 미리 넣어 두는 예시 (제주 여행자 설문)
  const EXAMPLE = {
    title: '제주 여행자 불편 사항 설문',
    description: '제주 여행 중 겪는 불편을 파악해 여행자에게 꼭 필요한 앱을 만들기 위한 설문입니다. (약 3분 소요, 총 9문항)',
    questions: [
      ['연령대는 어떻게 되시나요?', '객관식', '', '', ['10대~20대', '30대', '40대', '50대', '60대 이상']],
      ['누구와 함께 여행하고 계신가요?', '객관식', '', '', ['혼자', '친구/연인', '어린 자녀를 둔 가족', '부모님·어르신 동반 가족', '단체/동호회']],
      ['제주에서 주로 이용하는 이동 수단은 무엇인가요?', '객관식', '', '', ['렌터카', '택시', '버스 등 대중교통', '자전거·전동 킥보드', '도보']],
      ['이동할 때 가장 불편한 점은 무엇인가요? (1개 선택)', '객관식', '', '', ['대중교통 배차 간격이 길고 정보 확인이 어렵다', '택시 호출이 어렵다', '주차 공간 찾기가 어렵다', '길이 헷갈리거나 지도 앱 정보가 부정확하다', '불편한 점 없음']],
      ['여행 정보를 주로 어디에서 얻으시나요?', '객관식', '', '', ['인스타그램·유튜브 등 SNS', '네이버·카카오 지도 후기', '블로그·커뮤니티', '지인 추천', '관광 안내소·공식 관광 앱']],
      ['맛집·관광지를 고를 때 가장 불편한 점은 무엇인가요? (1개 선택)', '객관식', '', '', ['광고성 후기가 많아 믿기 어렵다', '영업시간·휴무일 정보가 틀린 경우가 많다', '대기 시간과 혼잡도를 알 수 없다', '정보가 여러 앱에 흩어져 있다', '불편한 점 없음']],
      ['날씨 변화(비·강풍·안개 등)에 대응하기 어려웠던 적이 있나요?', '객관식', '', '', ['자주 있다', '가끔 있다', '거의 없다']],
      ['앱에 가장 있었으면 하는 기능은 무엇인가요? (최대 2개 선택)', '체크박스', '', 2, ['실시간 교통·주차 정보', '날씨별 추천 코스', '맛집·관광지 혼잡도 및 영업 정보', '일정 자동 짜기', '응급·의료·긴급 정보 안내', '외국어 통역·안내']],
      ['제주 여행 중 겪은 가장 큰 불편이나 앱에 바라는 점을 자유롭게 적어 주세요.', '장문형', '', '', []]
    ]
  };

  // ---------- 양식 만들기 ----------
  function buildTemplate(version) {
    const rows = [
      ['폼 제목', EXAMPLE.title],
      ['폼 설명', EXAMPLE.description],
      ['※ 4행 머리글은 바꾸지 마세요. 5행부터 한 줄에 질문 하나씩 적고, 쓰지 않는 줄은 지우거나 비워 두면 됩니다.'],
      HEADER,
      ...EXAMPLE.questions.map((q, i) => [i + 1, q[0], q[1], q[2], q[3], ...q[4]])
    ];
    const styles = { '0,0': 2, '1,0': 2, '2,0': 3 };
    HEADER.forEach((_, c) => { styles[`${HEADER_ROW - 1},${c}`] = 1; });
    const last = 200; // 5~200행에 선택 목록(드롭다운) 적용
    const help = [
      ['설문지 엑셀 양식 사용법' + (version ? ` (확장 프로그램 v${version})` : '')],
      [''],
      ['1. "설문지" 시트의 B1에 폼 제목, B2에 폼 설명을 적습니다.'],
      ['2. 5행부터 한 줄에 질문 하나씩 적습니다. 4행 머리글은 바꾸지 마세요.'],
      ['3. 유형: 객관식 / 체크박스 / 단답형 / 장문형 중에서 고릅니다. (칸을 누르면 목록이 나와요)'],
      ['   - 객관식: 보기 중 하나만 고름'],
      ['   - 체크박스: 여러 개 고름. "최대 선택"에 숫자를 넣으면 그 개수까지만 고를 수 있음'],
      ['   - 단답형: 짧은 글로 답함 (보기 칸은 비워 두기)'],
      ['   - 장문형: 긴 글로 답함 (보기 칸은 비워 두기)'],
      ['   - 유형을 비워 두면 보기가 있으면 객관식, 없으면 장문형으로 만듭니다.'],
      ['4. 필수: "예"를 고르면 꼭 답해야 하는 질문이 됩니다.'],
      ['5. 보기1~보기10에 보기를 한 칸에 하나씩 적습니다. (최대 10개)'],
      ['6. 저장한 뒤, 구글 폼 편집 화면에서 확장 프로그램을 눌러 이 파일을 올리면 자동으로 입력됩니다.'],
      [''],
      ['※ 번호 칸은 정리용이라 폼에는 들어가지 않습니다. 질문 앞에 번호를 붙이고 싶으면 질문 칸에 직접 적으세요. (예: Q1. 연령대는…)']
    ];
    return MiniXlsx.build([
      {
        name: '설문지',
        rows,
        cols: [10, 52, 11, 7, 10, ...Array(MAX_OPTIONS).fill(24)],
        styles,
        freezeRow: HEADER_ROW,
        merges: ['B1:J1', 'B2:J2', 'A3:J3'],
        validations: [
          { sqref: `C${HEADER_ROW + 1}:C${last}`, list: TYPES },
          { sqref: `D${HEADER_ROW + 1}:D${last}`, list: ['예', '아니오'] }
        ]
      },
      { name: '사용법', rows: help, cols: [110], styles: { '0,0': 2 } }
    ]);
  }

  // ---------- 엑셀 → 설문 ----------
  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  function typeOf(raw, hasOptions) {
    const t = norm(raw).replace(/\s/g, '');
    if (!t) return hasOptions ? 'single' : 'text';
    if (/^(객관식(질문)?|단일(선택)?|라디오)$/.test(t)) return 'single';
    if (/^(체크박스|복수(선택)?|다중(선택)?|중복(선택)?)$/.test(t)) return 'multi';
    if (/^(단답(형)?)$/.test(t)) return 'short';
    if (/^(장문(형)?|주관식|서술(형)?)$/.test(t)) return 'text';
    return null;
  }

  // sheets: MiniXlsx.read 결과 → { survey, errors: [막는 문제], warnings: [알림] }
  function fromSheets(sheets) {
    const errors = [];
    const warnings = [];
    const sheet = sheets.find((s) => s.name === '설문지') ||
      sheets.find((s) => s.rows.some((r) => r.some((c) => norm(c) === '질문')));
    if (!sheet) return { survey: null, warnings, errors: ['"질문" 머리글이 있는 시트를 찾지 못했어요. 양식을 다시 내려받아 사용해 주세요.'] };

    const rows = sheet.rows;
    const h = rows.findIndex((r) => r.some((c) => norm(c) === '질문'));
    const head = rows[h].map(norm);
    const col = (names) => head.findIndex((x) => names.includes(x.replace(/\s/g, '')));
    const qCol = head.indexOf('질문');
    const typeCol = col(['유형', '질문유형']);
    const reqCol = col(['필수']);
    const maxCol = col(['최대선택', '최대선택개수', '최대']);
    const optCols = head.map((x, i) => (/^보기\s*\d*$/.test(x) ? i : -1)).filter((i) => i >= 0);

    const survey = { title: '', description: '', questions: [] };
    for (let r = 0; r < h; r++) {
      const key = norm(rows[r][0]).replace(/\s/g, '');
      if (['폼제목', '제목', '설문제목'].includes(key)) survey.title = norm(rows[r][1]);
      if (['폼설명', '설명', '설문설명'].includes(key)) survey.description = String(rows[r][1] || '').trim();
    }

    for (let r = h + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const title = norm(row[qCol]);
      if (!title) continue;
      const line = r + 1; // 엑셀 행 번호
      let options = optCols.map((c) => norm(row[c])).filter(Boolean);
      // 보기를 한 칸에 줄바꿈으로 적은 경우도 허용
      if (options.length === 1 && /\n/.test(String(row[optCols[0]]))) {
        options = String(row[optCols[0]]).split(/\r?\n/).map(norm).filter(Boolean);
      }
      const type = typeOf(typeCol >= 0 ? row[typeCol] : '', options.length > 0);
      if (!type) { errors.push(`${line}행: 유형 "${norm(row[typeCol])}"을(를) 알 수 없어요. (${TYPES.join(' / ')})`); continue; }
      if ((type === 'single' || type === 'multi') && options.length === 0) {
        errors.push(`${line}행: ${type === 'single' ? '객관식' : '체크박스'} 질문인데 보기가 없어요.`); continue;
      }
      const q = { title, type, options: type === 'short' || type === 'text' ? [] : options };
      if (type === 'multi' && maxCol >= 0) {
        const m = parseInt(norm(row[maxCol]), 10);
        if (m > 0) {
          if (m >= options.length) warnings.push(`${line}행: 최대 선택(${m})이 보기 수(${options.length})보다 작지 않아서 제한 없이 만듭니다.`);
          else q.max = m;
        }
      }
      if (reqCol >= 0 && /^(예|네|y|yes|o|true|필수|1)$/i.test(norm(row[reqCol]))) q.required = true;
      survey.questions.push(q);
    }
    if (!survey.questions.length) errors.push('질문이 하나도 없어요. 5행부터 질문을 적어 주세요.');
    return { survey, errors, warnings };
  }

  return { buildTemplate, fromSheets, TYPES };
})();

if (typeof module !== 'undefined') module.exports = { SurveyTemplate };
