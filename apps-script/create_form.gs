/**
 * 제주 여행자 불편 사항 설문 - 구글 폼 자동 생성 스크립트
 *
 * 사용법: script.google.com > 새 프로젝트 > 이 코드를 붙여넣기 > createJejuSurvey 실행(▶)
 * 처음 실행하면 권한 승인 창이 뜹니다. 실행이 끝나면 [보기] > [로그]에 폼 주소가 출력됩니다.
 */

// true로 바꾸면 Q1~Q8을 필수 응답으로 만듭니다. (Q9 주관식은 항상 선택 입력)
const REQUIRE_ANSWERS = false;

const SURVEY = [
  { type: 'single', title: 'Q1. 연령대는 어떻게 되시나요?',
    choices: ['10대~20대', '30대', '40대', '50대', '60대 이상'] },
  { type: 'single', title: 'Q2. 누구와 함께 여행하고 계신가요?',
    choices: ['혼자', '친구/연인', '어린 자녀를 둔 가족', '부모님·어르신 동반 가족', '단체/동호회'] },
  { type: 'single', title: 'Q3. 제주에서 주로 이용하는 이동 수단은 무엇인가요?',
    choices: ['렌터카', '택시', '버스 등 대중교통', '자전거·전동 킥보드', '도보'] },
  { type: 'single', title: 'Q4. 이동할 때 가장 불편한 점은 무엇인가요? (1개 선택)',
    choices: ['대중교통 배차 간격이 길고 정보 확인이 어렵다', '택시 호출이 어렵다', '주차 공간 찾기가 어렵다',
              '길이 헷갈리거나 지도 앱 정보가 부정확하다', '불편한 점 없음'] },
  { type: 'single', title: 'Q5. 여행 정보를 주로 어디에서 얻으시나요?',
    choices: ['인스타그램·유튜브 등 SNS', '네이버·카카오 지도 후기', '블로그·커뮤니티', '지인 추천', '관광 안내소·공식 관광 앱'] },
  { type: 'single', title: 'Q6. 맛집·관광지를 고를 때 가장 불편한 점은 무엇인가요? (1개 선택)',
    choices: ['광고성 후기가 많아 믿기 어렵다', '영업시간·휴무일 정보가 틀린 경우가 많다', '대기 시간과 혼잡도를 알 수 없다',
              '정보가 여러 앱에 흩어져 있다', '불편한 점 없음'] },
  { type: 'single', title: 'Q7. 날씨 변화(비·강풍·안개 등)에 대응하기 어려웠던 적이 있나요?',
    choices: ['자주 있다', '가끔 있다', '거의 없다'] },
  { type: 'multi', max: 2, title: 'Q8. 앱에 가장 있었으면 하는 기능은 무엇인가요? (최대 2개 선택)',
    choices: ['실시간 교통·주차 정보', '날씨별 추천 코스', '맛집·관광지 혼잡도 및 영업 정보',
              '일정 자동 짜기', '응급·의료·긴급 정보 안내', '외국어 통역·안내'] },
  { type: 'text', title: 'Q9. 제주 여행 중 겪은 가장 큰 불편이나 앱에 바라는 점을 자유롭게 적어 주세요.' }
];

function createJejuSurvey() {
  const form = FormApp.create('제주 여행자 불편 사항 설문');
  form.setDescription('제주 여행 중 겪는 불편을 파악해 여행자에게 꼭 필요한 앱을 만들기 위한 설문입니다. (약 3분 소요, 총 9문항)');
  form.setConfirmationMessage('소중한 의견 감사합니다! 즐겁고 안전한 제주 여행 되세요 🌊');

  SURVEY.forEach(function (q) {
    if (q.type === 'single') {
      form.addMultipleChoiceItem()
        .setTitle(q.title)
        .setChoiceValues(q.choices)
        .setRequired(REQUIRE_ANSWERS);
    } else if (q.type === 'multi') {
      const item = form.addCheckboxItem()
        .setTitle(q.title)
        .setChoiceValues(q.choices)
        .setRequired(REQUIRE_ANSWERS);
      // 최대 선택 개수 제한
      item.setValidation(
        FormApp.createCheckboxValidation()
          .requireSelectAtMost(q.max)
          .setHelpText('최대 ' + q.max + '개까지만 선택할 수 있어요.')
          .build()
      );
    } else {
      form.addParagraphTextItem().setTitle(q.title).setRequired(false);
    }
  });

  Logger.log('편집 주소: ' + form.getEditUrl());
  Logger.log('응답 주소: ' + form.getPublishedUrl());
}
