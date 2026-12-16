/**
 * 오름 감귤연구소 설문조사 — 테스트 응답 50개 자동 제출
 *
 * 사용법
 *   1. 구글 폼 편집 화면 ⋮ → 스크립트 편집기(Apps Script) 를 열고 이 코드를 붙여 넣습니다.
 *   2. 위쪽 함수 목록에서 previewResponses 를 골라 실행 → 실행 로그에서 만들어질 응답 미리 보기 (제출 안 함)
 *   3. submitTestResponses 를 골라 실행 → 응답 50개 제출
 *   4. 실제 설문을 받기 전에는 폼의 응답 탭 → ⋮ → "모든 응답 삭제"로 테스트 응답을 지우세요.
 *      (이 응답은 가상의 여행자를 흉내 낸 테스트 데이터입니다. 실제 조사 결과로 쓰면 안 됩니다.)
 *
 * 문항 순서(1~10)와 보기 문구가 폼과 같아야 합니다. 다르면 실행 전에 오류로 멈춥니다.
 */

// 폼 ⋮ → Apps Script로 열었으면 그 폼을, 따로 만든 프로젝트면 아래 ID의 폼을 씁니다.
const FORM_ID = '1jbW8PRtzbnz8ZgUY__P6jPButAkumiUb6Ga8IykteyU';
function getForm() {
  try { const f = FormApp.getActiveForm(); if (f) return f; } catch (e) { /* 폼에 붙은 스크립트가 아님 */ }
  return FormApp.openById(FORM_ID);
}

const TOTAL = 50;
const SEED = 20261215; // 같은 값이면 매번 같은 응답이 만들어짐

// ---------- 여행자 유형 ----------
// 각 문항의 보기별 가중치 (숫자가 클수록 자주 고름)
const PERSONAS = [
  {
    name: '20대 커플', count: 12,
    age: { '20대': 9, '30대': 1 },
    trip: { '친구·연인과': 1 },
    buy: { '맛·품질': 3, '디자인·패키지': 6, '가격': 2, '제주에서만 살 수 있는 희소성': 4, '선물하기 좋은지': 3, '이야기·의미': 3 },
    opinion: { '만족한다': 1, '어디서나 비슷해서 식상하다': 6, '품질이 아쉽다': 1, '디자인이 아쉽다': 3, '잘 모르겠다': 1 },
    product: { 'No.01 새별오름 한라봉 청': 3, 'No.02 용눈이오름 천혜향 청': 4, 'No.03 다랑쉬오름 감귤 청': 2, '3종 세트': 3 },
    design: [0, 1, 2, 5, 4],   // 1~5점 가중치
    price: { '1만 원 미만': 3, '1만~1만 5천 원': 6, '1만 5천~2만 원': 2, '2만 원 이상': 0 },
    stamp: { '꼭 참여하겠다': 5, '기회가 되면 참여하겠다': 5, '관심 없다': 1 },
    eco: { '더 사고 싶어진다': 4, '조금 긍정적이다': 5, '영향 없다': 1 },
    commentRate: 0.5,
    comments: [
      '커플 세트나 작은 용량 2병 세트가 있으면 좋겠어요.',
      '병 디자인이 예뻐서 사진 찍기 좋으면 무조건 살 것 같아요.',
      '오름 스탬프 이벤트를 데이트 코스랑 묶어서 알려 주세요.',
      '공항 면세점에서도 살 수 있으면 좋겠어요.',
      '시음해 볼 수 있는 팝업 매장이 있으면 좋겠어요.',
      '한라봉 청으로 만든 에이드 메뉴도 같이 팔아 주세요.'
    ]
  },
  {
    name: '혼자 여행', count: 9,
    age: { '20대': 5, '30대': 4, '40대 이상': 1 },
    trip: { '혼자': 1 },
    buy: { '맛·품질': 6, '디자인·패키지': 2, '가격': 3, '제주에서만 살 수 있는 희소성': 5, '선물하기 좋은지': 1, '이야기·의미': 4 },
    opinion: { '만족한다': 1, '어디서나 비슷해서 식상하다': 5, '품질이 아쉽다': 3, '디자인이 아쉽다': 1, '잘 모르겠다': 1 },
    product: { 'No.01 새별오름 한라봉 청': 3, 'No.02 용눈이오름 천혜향 청': 3, 'No.03 다랑쉬오름 감귤 청': 4, '3종 세트': 1 },
    design: [0, 1, 3, 4, 3],
    price: { '1만 원 미만': 4, '1만~1만 5천 원': 5, '1만 5천~2만 원': 1, '2만 원 이상': 0 },
    stamp: { '꼭 참여하겠다': 4, '기회가 되면 참여하겠다': 4, '관심 없다': 2 },
    eco: { '더 사고 싶어진다': 5, '조금 긍정적이다': 3, '영향 없다': 1 },
    commentRate: 0.6,
    comments: [
      '혼자 먹기엔 250ml가 많아서 100ml 소용량이 있으면 좋겠어요.',
      '오름마다 얽힌 이야기를 라벨 뒷면에 적어 주면 좋겠어요.',
      '뚜벅이 여행자라 택배로 집까지 보내 주는 서비스가 있으면 좋겠어요.',
      '설탕을 줄인 버전이 있으면 사고 싶어요.',
      '오름 보호에 얼마가 쓰였는지 공개해 주면 믿음이 갈 것 같아요.'
    ]
  },
  {
    name: '가족 여행', count: 10,
    age: { '30대': 5, '40대 이상': 5 },
    trip: { '가족과': 1 },
    buy: { '맛·품질': 7, '디자인·패키지': 1, '가격': 5, '제주에서만 살 수 있는 희소성': 2, '선물하기 좋은지': 5, '이야기·의미': 1 },
    opinion: { '만족한다': 3, '어디서나 비슷해서 식상하다': 4, '품질이 아쉽다': 3, '디자인이 아쉽다': 1, '잘 모르겠다': 1 },
    product: { 'No.01 새별오름 한라봉 청': 2, 'No.02 용눈이오름 천혜향 청': 2, 'No.03 다랑쉬오름 감귤 청': 3, '3종 세트': 5 },
    design: [0, 1, 3, 5, 2],
    price: { '1만 원 미만': 3, '1만~1만 5천 원': 5, '1만 5천~2만 원': 3, '2만 원 이상': 1 },
    stamp: { '꼭 참여하겠다': 3, '기회가 되면 참여하겠다': 5, '관심 없다': 2 },
    eco: { '더 사고 싶어진다': 4, '조금 긍정적이다': 4, '영향 없다': 2 },
    commentRate: 0.5,
    comments: [
      '아이들도 먹을 수 있게 무설탕이나 저당 제품이 있으면 좋겠어요.',
      '친척들 선물용으로 3종 세트를 여러 개 사면 할인해 주세요.',
      '아이들과 함께하는 오름 스탬프 투어였으면 좋겠어요.',
      '유리병이 무거워서 가방에 넣기 부담돼요. 가벼운 용기도 있으면 좋겠어요.',
      '마트나 편의점에서도 쉽게 살 수 있으면 좋겠어요.'
    ]
  },
  {
    name: '외국인 여행자', count: 7,
    age: { '20대': 4, '30대': 3 },
    trip: { '친구·연인과': 3, '혼자': 3, '가족과': 1 },
    buy: { '맛·품질': 3, '디자인·패키지': 5, '가격': 2, '제주에서만 살 수 있는 희소성': 6, '선물하기 좋은지': 4, '이야기·의미': 2 },
    opinion: { '만족한다': 2, '어디서나 비슷해서 식상하다': 2, '품질이 아쉽다': 1, '디자인이 아쉽다': 1, '잘 모르겠다': 5 },
    product: { 'No.01 새별오름 한라봉 청': 4, 'No.02 용눈이오름 천혜향 청': 3, 'No.03 다랑쉬오름 감귤 청': 2, '3종 세트': 3 },
    design: [0, 1, 2, 4, 5],
    price: { '1만 원 미만': 2, '1만~1만 5천 원': 5, '1만 5천~2만 원': 3, '2만 원 이상': 1 },
    stamp: { '꼭 참여하겠다': 3, '기회가 되면 참여하겠다': 5, '관심 없다': 2 },
    eco: { '더 사고 싶어진다': 4, '조금 긍정적이다': 4, '영향 없다': 2 },
    commentRate: 0.7,
    comments: [
      'Please add English labels and how to use the syrup (tea, soda, etc.).',
      'I want to take it home on the plane. A smaller bottle under 100ml would help.',
      '英語や日本語の説明があると嬉しいです。',
      '希望有中文说明，也可以用支付宝付款。',
      'The stamp event sounds fun, but the app should support English.',
      '라벨에 영어 설명이 있으면 좋겠어요. 외국 친구 선물로 사고 싶어요.'
    ]
  },
  {
    name: '대학생 친구 여행', count: 5,
    age: { '10대': 2, '20대': 5 },
    trip: { '친구·연인과': 1 },
    buy: { '맛·품질': 3, '디자인·패키지': 5, '가격': 7, '제주에서만 살 수 있는 희소성': 3, '선물하기 좋은지': 2, '이야기·의미': 1 },
    opinion: { '만족한다': 2, '어디서나 비슷해서 식상하다': 5, '품질이 아쉽다': 1, '디자인이 아쉽다': 2, '잘 모르겠다': 2 },
    product: { 'No.01 새별오름 한라봉 청': 4, 'No.02 용눈이오름 천혜향 청': 3, 'No.03 다랑쉬오름 감귤 청': 4, '3종 세트': 1 },
    design: [1, 1, 3, 4, 3],
    price: { '1만 원 미만': 7, '1만~1만 5천 원': 3, '1만 5천~2만 원': 0, '2만 원 이상': 0 },
    stamp: { '꼭 참여하겠다': 6, '기회가 되면 참여하겠다': 3, '관심 없다': 1 },
    eco: { '더 사고 싶어진다': 3, '조금 긍정적이다': 4, '영향 없다': 3 },
    commentRate: 0.4,
    comments: [
      '학생 할인이나 1+1 이벤트가 있으면 좋겠어요.',
      '연구원 배지가 굿즈로 예쁘게 나오면 다 모을 것 같아요.',
      '인스타 인증 이벤트 해 주세요!',
      '가격이 조금만 더 저렴하면 좋겠어요.'
    ]
  },
  {
    name: '단체·패키지 여행', count: 4,
    age: { '40대 이상': 1 },
    trip: { '단체·패키지': 1 },
    buy: { '맛·품질': 6, '디자인·패키지': 1, '가격': 5, '제주에서만 살 수 있는 희소성': 2, '선물하기 좋은지': 6, '이야기·의미': 1 },
    opinion: { '만족한다': 5, '어디서나 비슷해서 식상하다': 2, '품질이 아쉽다': 2, '디자인이 아쉽다': 0, '잘 모르겠다': 2 },
    product: { 'No.01 새별오름 한라봉 청': 3, 'No.02 용눈이오름 천혜향 청': 2, 'No.03 다랑쉬오름 감귤 청': 2, '3종 세트': 4 },
    design: [0, 1, 4, 4, 1],
    price: { '1만 원 미만': 3, '1만~1만 5천 원': 5, '1만 5천~2만 원': 2, '2만 원 이상': 1 },
    stamp: { '꼭 참여하겠다': 1, '기회가 되면 참여하겠다': 3, '관심 없다': 5 },
    eco: { '더 사고 싶어진다': 3, '조금 긍정적이다': 4, '영향 없다': 3 },
    commentRate: 0.4,
    comments: [
      '글씨를 크게 써 주시면 좋겠어요.',
      '관광버스가 서는 기념품 가게에서도 팔아 주세요.',
      '여러 개 사면 박스 포장을 해 주면 좋겠어요.'
    ]
  },
  {
    name: '제주 방문 예정', count: 3,
    age: { '20대': 2, '30대': 1 },
    trip: { '아직 가본 적 없음': 1 },
    buy: { '맛·품질': 4, '디자인·패키지': 4, '가격': 3, '제주에서만 살 수 있는 희소성': 5, '선물하기 좋은지': 3, '이야기·의미': 2 },
    opinion: { '만족한다': 1, '어디서나 비슷해서 식상하다': 2, '품질이 아쉽다': 0, '디자인이 아쉽다': 1, '잘 모르겠다': 6 },
    product: { 'No.01 새별오름 한라봉 청': 3, 'No.02 용눈이오름 천혜향 청': 3, 'No.03 다랑쉬오름 감귤 청': 3, '3종 세트': 2 },
    design: [0, 1, 2, 4, 3],
    price: { '1만 원 미만': 3, '1만~1만 5천 원': 5, '1만 5천~2만 원': 1, '2만 원 이상': 0 },
    stamp: { '꼭 참여하겠다': 4, '기회가 되면 참여하겠다': 4, '관심 없다': 1 },
    eco: { '더 사고 싶어진다': 4, '조금 긍정적이다': 4, '영향 없다': 1 },
    commentRate: 0.5,
    comments: [
      '온라인 스토어에서 먼저 살 수 있으면 좋겠어요.',
      '제주에 가면 어느 오름부터 가면 좋을지 추천도 같이 해 주세요.'
    ]
  }
];

// ---------- 난수 (SEED 고정) ----------
let rngState = SEED;
function rand() {
  rngState = (rngState * 1664525 + 1013904223) % 4294967296;
  return rngState / 4294967296;
}
function pickWeighted(weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const sum = entries.reduce((a, [, w]) => a + w, 0);
  let r = rand() * sum;
  for (const [k, w] of entries) { if ((r -= w) < 0) return k; }
  return entries[entries.length - 1][0];
}
function pickManyWeighted(weights, n) {
  const w = Object.assign({}, weights);
  const out = [];
  for (let i = 0; i < n && Object.values(w).some((x) => x > 0); i++) {
    const k = pickWeighted(w);
    out.push(k);
    w[k] = 0;
  }
  return out;
}
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

// ---------- 응답 만들기 ----------
function buildRespondents() {
  rngState = SEED;
  const people = [];
  PERSONAS.forEach((p) => { for (let i = 0; i < p.count; i++) people.push(p); });
  if (people.length !== TOTAL) throw new Error('유형별 인원 합계가 ' + TOTAL + '명이 아니에요: ' + people.length);
  shuffle(people); // 유형이 섞여서 제출되도록
  const usedComments = {};
  return people.map((p) => {
    const nBuy = rand() < 0.75 ? 2 : 1; // 최대 2개
    let comment = '';
    if (rand() < p.commentRate) {
      const left = p.comments.filter((c) => !usedComments[c]);
      const pool = left.length ? left : p.comments;
      comment = pool[Math.floor(rand() * pool.length)];
      usedComments[comment] = true;
    }
    const designWeights = {}; p.design.forEach((w, i) => { designWeights[i + 1] = w; });
    return {
      persona: p.name,
      answers: [
        pickWeighted(p.age),
        pickWeighted(p.trip),
        pickManyWeighted(p.buy, nBuy),
        pickWeighted(p.opinion),
        pickWeighted(p.product),
        Number(pickWeighted(designWeights)),
        pickWeighted(p.price),
        pickWeighted(p.stamp),
        pickWeighted(p.eco),
        comment
      ]
    };
  });
}

// ---------- 폼 확인 ----------
const EXPECTED_TYPES = [
  FormApp.ItemType.MULTIPLE_CHOICE, FormApp.ItemType.MULTIPLE_CHOICE, FormApp.ItemType.CHECKBOX,
  FormApp.ItemType.MULTIPLE_CHOICE, FormApp.ItemType.MULTIPLE_CHOICE, FormApp.ItemType.SCALE,
  FormApp.ItemType.MULTIPLE_CHOICE, FormApp.ItemType.MULTIPLE_CHOICE, FormApp.ItemType.MULTIPLE_CHOICE,
  FormApp.ItemType.PARAGRAPH_TEXT
];

function getQuestions(form) {
  const items = form.getItems().filter((it) => EXPECTED_TYPES.indexOf(it.getType()) >= 0 ||
    it.getType() === FormApp.ItemType.TEXT);
  if (items.length !== EXPECTED_TYPES.length) {
    throw new Error('질문 수가 ' + EXPECTED_TYPES.length + '개가 아니에요 (' + items.length + '개). 폼을 확인해 주세요.');
  }
  items.forEach((it, i) => {
    if (it.getType() !== EXPECTED_TYPES[i]) throw new Error((i + 1) + '번 질문 유형이 달라요: ' + it.getType());
  });
  return items;
}

function choicesOf(item) {
  const t = item.getType();
  if (t === FormApp.ItemType.MULTIPLE_CHOICE) return item.asMultipleChoiceItem().getChoices().map((c) => c.getValue());
  if (t === FormApp.ItemType.CHECKBOX) return item.asCheckboxItem().getChoices().map((c) => c.getValue());
  return null;
}

// 만든 응답의 보기가 폼에 실제로 있는지 모두 확인
function validate(items, people) {
  people.forEach((person, n) => {
    person.answers.forEach((a, i) => {
      const choices = choicesOf(items[i]);
      if (!choices) return;
      (Array.isArray(a) ? a : [a]).forEach((v) => {
        if (choices.indexOf(v) < 0) throw new Error((n + 1) + '번째 응답자 ' + (i + 1) + '번 질문: 폼에 없는 보기 "' + v + '"');
      });
    });
  });
}

// ---------- 실행 함수 ----------

/** 제출하지 않고 만들어질 응답만 로그로 보여 줍니다. */
function previewResponses() {
  const form = getForm();
  const items = getQuestions(form);
  const people = buildRespondents();
  validate(items, people);
  const counts = {};
  people.forEach((p, n) => {
    counts[p.persona] = (counts[p.persona] || 0) + 1;
    Logger.log((n + 1) + '. [' + p.persona + '] ' + JSON.stringify(p.answers));
  });
  Logger.log('유형별 인원: ' + JSON.stringify(counts));
}

/** 응답 50개를 폼에 제출합니다. */
function submitTestResponses() {
  const form = getForm();
  const items = getQuestions(form);
  const people = buildRespondents();
  validate(items, people);
  const before = form.getResponses().length;

  people.forEach((person, n) => {
    const res = form.createResponse();
    person.answers.forEach((a, i) => {
      const it = items[i];
      switch (it.getType()) {
        case FormApp.ItemType.MULTIPLE_CHOICE: res.withItemResponse(it.asMultipleChoiceItem().createResponse(a)); break;
        case FormApp.ItemType.CHECKBOX: res.withItemResponse(it.asCheckboxItem().createResponse(a)); break;
        case FormApp.ItemType.SCALE: res.withItemResponse(it.asScaleItem().createResponse(a)); break;
        case FormApp.ItemType.PARAGRAPH_TEXT: if (a) res.withItemResponse(it.asParagraphTextItem().createResponse(a)); break;
      }
    });
    res.submit();
    if ((n + 1) % 10 === 0) Logger.log((n + 1) + '개 제출');
  });

  const after = form.getResponses().length;
  Logger.log('완료: 응답 ' + (after - before) + '개 제출 (전체 ' + after + '개)');
}
