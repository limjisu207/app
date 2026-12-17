/**
 * 오름 앱의 AI 중간 서버 (구글 Apps Script)
 *
 * 하는 일: 앱이 보낸 요청(고정 지시 + 취향 + 오름 목록)을 받아 AI 서비스(Claude)에 전달하고,
 *          AI의 답(JSON)을 앱에 돌려줍니다. API 키는 이 서버의 '스크립트 속성'에만 둡니다.
 *
 * ★ 이 파일에는 API 키를 쓰지 않습니다. 키는 아래 '설치 방법'대로 스크립트 속성에 넣으세요.
 *
 * 설치 방법 (자세한 그림 설명은 docs/AI연결구조.md 8번)
 *  1. https://script.google.com → 새 프로젝트 → 이 파일 내용을 붙여 넣기
 *  2. 왼쪽 톱니바퀴 '프로젝트 설정' → 맨 아래 '스크립트 속성' → 속성 추가
 *       AI_API_KEY  = (발급받은 키)          ← 필수
 *       AI_MODEL    = claude-sonnet-5-5      ← 선택 (비우면 이 값)
 *       DAILY_LIMIT = 100                    ← 선택 (하루 최대 호출 수, 비우면 100)
 *  3. 편집기 위쪽에서 함수 'testProxy'를 골라 ▶ 실행 → 권한 승인(직접) → 로그에 결과가 나오면 성공
 *  4. 오른쪽 위 '배포' → '새 배포' → 유형 '웹 앱'
 *       다음 사용자로 실행: 나 / 액세스 권한: 모든 사용자 → 배포 → 나온 '웹 앱 URL' 복사
 *  5. 앱 폴더의 config.js 에서  mode: "proxy",  endpoint: "(복사한 URL)"
 *
 * 다른 AI 서비스를 쓰려면 callAi_ 함수 하나만 바꾸면 됩니다.
 */

var API_URL = "https://api.anthropic.com/v1/messages";
var DEFAULT_MODEL = "claude-sonnet-5-5";
var MAX_BODY = 200000;   // 요청 최대 글자 수(너무 큰 요청은 거절)

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var key = props.getProperty("AI_API_KEY");
    if (!key) return out_({ error: "서버에 AI 키가 설정되지 않았어요" });

    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > MAX_BODY) return out_({ error: "요청이 비었거나 너무 커요" });
    var req = JSON.parse(raw);
    var bad = checkRequest_(req);
    if (bad) return out_({ error: bad });

    if (!takeQuota_(Number(props.getProperty("DAILY_LIMIT")) || 100)) {
      return out_({ error: "오늘 호출 한도를 넘었어요" });
    }

    var text = callAi_(key, props.getProperty("AI_MODEL") || DEFAULT_MODEL, req);
    var json = extractJson_(text);
    if (!json) return out_({ error: "AI 답을 읽지 못했어요" });
    return out_(json);
  } catch (err) {
    return out_({ error: "서버 오류: " + String(err).slice(0, 120) });
  }
}

/** 앱이 보낸 요청의 모양을 확인해요 (앱의 aiRequest 와 같은 모양). */
function checkRequest_(r) {
  if (!r || r.version !== 1) return "지원하지 않는 요청 형식이에요";
  if (typeof r.system !== "string" || !r.system.trim() || r.system.length > 20000) return "system 이 올바르지 않아요";
  if (!r.preferences || !r.context) return "preferences 또는 context 가 없어요";
  if (!Array.isArray(r.oreums) || r.oreums.length < 3 || r.oreums.length > 200) return "oreums 가 올바르지 않아요";
  return "";
}

/** 하루 호출 수를 세서, 한도를 넘으면 false. (주소를 아는 누구나 호출할 수 있어서 키 사용량을 지키는 장치) */
function takeQuota_(limit) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var today = Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd");
    var k = "COUNT_" + today;
    var n = Number(props.getProperty(k)) || 0;
    if (n >= limit) return false;
    props.setProperty(k, String(n + 1));
    return true;
  } finally {
    lock.releaseLock();
  }
}

/** AI 서비스(Claude Messages API)를 부르고 답 글을 돌려줘요. 서비스를 바꾸려면 이 함수만 고치세요. */
function callAi_(key, model, req) {
  var user = JSON.stringify({ context: req.context, preferences: req.preferences, oreums: req.oreums });
  var res = UrlFetchApp.fetch(API_URL, {
    method: "post",
    contentType: "application/json",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
    payload: JSON.stringify({ model: model, max_tokens: 1024, system: req.system, messages: [{ role: "user", content: user }] }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var body = res.getContentText();
  if (code !== 200) throw new Error("AI 서비스 응답 " + code);
  var j = JSON.parse(body);
  var parts = (j.content || []).filter(function (c) { return c.type === "text"; });
  if (!parts.length) throw new Error("AI 답에 글이 없어요");
  return parts[0].text;
}

/** AI가 JSON 앞뒤에 글이나 ``` 를 붙여도 첫 { 부터 마지막 } 까지만 꺼내요. */
function extractJson_(text) {
  var a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch (e) { return null; }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** 편집기에서 직접 실행해 보는 시험용 함수 (배포 전에 한 번 실행하세요). 작은 가짜 요청으로 AI를 한 번 부릅니다. */
function testProxy() {
  var fake = {
    version: 1,
    system: "당신은 오름 추천 도우미입니다. oreums 목록 안에서만 3곳을 골라 JSON 하나로만 답하세요. 형식: {\"picks\":[{\"id\":숫자,\"reason\":\"한 줄\"}],\"course\":\"설명\"}",
    context: { lang: "ko", weather: "clear" },
    preferences: { who: { value: "가족", label: "가족" } },
    oreums: [
      { id: 1, name: "가짜오름A", summary: "시험용" },
      { id: 2, name: "가짜오름B", summary: "시험용" },
      { id: 3, name: "가짜오름C", summary: "시험용" }
    ]
  };
  var res = doPost({ postData: { contents: JSON.stringify(fake) } });
  Logger.log(res.getContent());
}
