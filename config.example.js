// 구글 지도 API 키를 따옴표 안에 붙여 넣으세요.
// 예) const GOOGLE_MAPS_API_KEY = "AIza...";
// 주의: 이 파일은 다른 사람에게 공유하거나 GitHub에 올리지 마세요.
const GOOGLE_MAPS_API_KEY = "";

// ── 오름 앱(index.html)의 AI 연결 설정 (키는 넣지 않아요) ──
// 이 파일을 config.js로 복사해서 쓰세요. 설명서: docs/AI연결구조.md
const AI_CONFIG = {
  mode: "off",        // "off" = 연결 안 함 (규칙 추천만) / "proxy" = endpoint로 요청
  endpoint: "",       // 중간 서버 주소. AI 키는 그 서버에만 두세요.
  timeoutMs: 15000,   // 이 시간 안에 답이 없으면 규칙 추천을 보여 줘요
};
