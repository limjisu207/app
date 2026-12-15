const $ = (id) => document.getElementById(id);
const VERSION = chrome.runtime.getManifest().version;
let survey = null;

$('ver').textContent = 'v' + VERSION;

function msg(text, cls) { const m = $('msg'); m.textContent = text; m.className = cls || ''; }
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const TYPE_NAME = { single: '객관식', multi: '체크박스', short: '단답형', text: '장문형', scale: '선형 배율' };

function showPreview(s, errors, warnings) {
  const p = $('preview');
  p.style.display = 'block';
  let html = '';
  if (errors.length) html += '<div class="err">' + errors.map((e) => '⛔ ' + esc(e)).join('<br>') + '</div>';
  if (warnings.length) html += '<div class="warn">' + warnings.map((w) => '⚠ ' + esc(w)).join('<br>') + '</div>';
  if (s && s.questions.length) {
    html += `<b>${esc(s.title || '(제목 없음)')}</b> · 질문 ${s.questions.length}개<ul style="margin:6px 0 0;padding-left:18px">` +
      s.questions.map((q) => `<li>${esc(q.title)} <i>[${TYPE_NAME[q.type]}${q.max ? ' 최대' + q.max : ''}` +
        `${q.scale ? ' ' + q.scale.min + '~' + q.scale.max : ''}` +
        `${q.options.length ? ', 보기 ' + q.options.length : ''}${q.required ? ', 필수' : ''}${q.help ? ', 설명' : ''}]</i></li>`).join('') + '</ul>';
  }
  p.innerHTML = html;
}

// 메모장에서 'ANSI'로 저장한 한글 텍스트(EUC-KR)도 읽을 수 있게 합니다.
async function readText(f) {
  const buf = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('euc-kr').decode(buf); }
}

async function loadFile(f) {
  if (!f) return;
  $('fname').textContent = f.name;
  survey = null;
  $('go').disabled = true;
  msg('');
  try {
    let result;
    if (/\.xlsx$/i.test(f.name)) {
      const sheets = await MiniXlsx.read(await f.arrayBuffer());
      result = SurveyTemplate.fromSheets(sheets);
    } else if (/\.(md|markdown|txt)$/i.test(f.name)) {
      result = parseSurveyText(await readText(f));
    } else {
      return msg('엑셀(.xlsx), .md, .txt 파일만 올릴 수 있어요. (.xls, .csv는 엑셀에서 .xlsx로 저장해 주세요)', 'err');
    }
    showPreview(result.survey, result.errors, result.warnings);
    if (result.errors.length) return msg('위 문제를 고친 뒤 다시 올려 주세요.', 'err');
    survey = result.survey;
    $('go').disabled = false;
  } catch (e) {
    $('preview').style.display = 'none';
    msg('파일을 읽지 못했어요: ' + e.message, 'err');
  }
}

$('template').addEventListener('click', () => {
  const blob = SurveyTemplate.buildTemplate(VERSION);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `설문지_양식_v${VERSION}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  msg('양식을 내려받았어요. 다운로드 폴더를 확인하세요.', 'ok');
});

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]));
['dragover', 'dragenter'].forEach((ev) => $('drop').addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.add('on'); }));
['dragleave', 'drop'].forEach((ev) => $('drop').addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.remove('on'); }));
$('drop').addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

$('go').addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/docs\.google\.com\/forms\/(u\/\d+\/)?d\/[^/]+\/edit/.test(tab.url || '')) {
      return msg('구글 폼 편집 화면(docs.google.com/forms/d/…/edit)에서 실행해 주세요.', 'err');
    }
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    await chrome.tabs.sendMessage(tab.id, {
      type: 'MDFORM_FILL',
      survey,
      opts: { required: $('required').checked, setHeader: $('setHeader').checked }
    });
    msg('시작했어요! 폼 화면 오른쪽 아래 진행 표시를 확인하세요.', 'ok');
    $('go').disabled = true;
    setTimeout(() => window.close(), 1500);
  } catch (e) {
    msg('실패: ' + e.message, 'err');
  }
});
