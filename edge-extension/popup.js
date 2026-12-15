const $ = (id) => document.getElementById(id);
let survey = null;

function msg(text, cls) { const m = $('msg'); m.textContent = text; m.className = cls || ''; }
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function showPreview(s) {
  const typeName = { single: '객관식', multi: '체크박스', text: '장문형' };
  $('preview').style.display = 'block';
  $('preview').innerHTML =
    `<b>${esc(s.title || '(제목 없음)')}</b> · 질문 ${s.questions.length}개<ul style="margin:6px 0 0;padding-left:18px">` +
    s.questions.map((q) => `<li>${esc(q.title)} <i>[${typeName[q.type]}${q.max ? ' 최대' + q.max : ''}${q.options.length ? ', 보기 ' + q.options.length : ''}]</i></li>`).join('') +
    '</ul>';
}

async function loadFile(f) {
  if (!f) return;
  const text = await f.text();
  survey = parseSurveyMd(text);
  $('fname').textContent = f.name;
  if (!survey.questions.length) {
    $('go').disabled = true;
    $('preview').style.display = 'none';
    return msg('질문을 찾지 못했어요. 질문이 **Q1. 내용** 형식인지 확인해 주세요.', 'err');
  }
  showPreview(survey);
  $('go').disabled = false;
  msg('');
}

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]));
['dragover', 'dragenter'].forEach((ev) => $('drop').addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.add('on'); }));
['dragleave', 'drop'].forEach((ev) => $('drop').addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.remove('on'); }));
$('drop').addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

$('go').addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/docs\.google\.com\/forms\/d\/[^/]+\/edit/.test(tab.url || '')) {
      return msg('구글 폼 편집 화면(docs.google.com/forms/d/…/edit)에서 실행해 주세요.', 'err');
    }
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    await chrome.tabs.sendMessage(tab.id, {
      type: 'MDFORM_FILL',
      survey,
      opts: { required: $('required').checked, setHeader: $('setHeader').checked }
    });
    msg('시작했어요! 폼 화면의 진행 표시를 확인하세요. 입력 중에는 화면을 건드리지 마세요.', 'ok');
    $('go').disabled = true;
    setTimeout(() => window.close(), 1200);
  } catch (e) {
    msg('실패: ' + e.message, 'err');
  }
});
