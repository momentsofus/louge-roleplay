const composer = document.querySelector('#composerInput');
const sendBtn = document.querySelector('#sendBtn');
const transcript = document.querySelector('#chatTranscript');
const streamText = document.querySelector('#streamText');
const typing = document.querySelector('#typing');
const streamReply = window.__LOUGE__?.streamReply || '';

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function scrollBottom() { transcript.scrollTop = transcript.scrollHeight; }
function autoGrow(el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 160) + 'px'; }

async function streamReplyText(text) {
  typing.style.display = 'inline-flex';
  streamText.textContent = '';
  const chunks = text.match(/.{1,3}/g) || [text];
  let out = '';
  for (const chunk of chunks) {
    out += chunk;
    streamText.textContent = out;
    scrollBottom();
    await sleep(42 + Math.random() * 58);
  }
  typing.style.display = 'none';
}

async function send() {
  const text = composer.value.trim();
  if (!text) return;
  const row = document.createElement('div');
  row.className = 'bubble-row user';
  row.innerHTML = `
    <div class="avatar g-amber">你</div>
    <div style="flex: 1; min-width: 0; position: relative;">
      <div class="bubble-meta"><span class="bubble-meta__name">你</span><span>你刚刚发送</span></div>
      <div class="bubble bubble-user"><div class="bubble-content"></div></div>
    </div>`;
  row.querySelector('.bubble-content').textContent = text;
  transcript.insertBefore(row, document.querySelector('#streamRow'));
  composer.value = '';
  autoGrow(composer);
  scrollBottom();
  await sleep(220);
  await streamReplyText(streamReply);
}

composer.addEventListener('input', () => autoGrow(composer));
composer.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
});
sendBtn.addEventListener('click', send);
scrollBottom();
