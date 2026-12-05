import { SERVICE_URL } from './config.js';
import { validateShare } from '../shared/validation.js';
const $ = (s) => document.querySelector(s),
  draftId = location.hash.slice(1),
  pendingKey = `pending-${draftId || 'options'}`;
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
let draft = { items: [], errors: [] },
  selected = new Set(),
  busy = false;
function status(message, error = false) {
  $('#status').textContent = message;
  $('#status').classList.toggle('error', error);
}
function update() {
  $('#selection').textContent = `선택한 상품 ${selected.size}개`;
  $('#create').disabled =
    busy || !selected.size || draft.errors.length > 0 || !$('#consent').checked;
  $('#select-all').checked = selected.size === draft.items.length && selected.size > 0;
  $('#select-all').indeterminate = selected.size > 0 && selected.size < draft.items.length;
}
function render(next) {
  draft = next;
  selected = new Set(draft.items.map((_, i) => i));
  $('#count').textContent = `장바구니 상품 ${draft.items.length}개`;
  $('#errors').replaceChildren(...draft.errors.map((e) => el('p', '', e)));
  $('#errors').hidden = !draft.errors.length;
  $('#items').replaceChildren(
    ...draft.items.map((item, i) => {
      const li = el('li', 'item'),
        check = el('input');
      check.type = 'checkbox';
      check.checked = true;
      check.setAttribute('aria-label', `${item.name} 공유 선택`);
      check.addEventListener('change', () => {
        check.checked ? selected.add(i) : selected.delete(i);
        update();
      });
      const body = el('div', 'item-body');
      body.append(
        el('h3', '', item.name),
        el('p', 'option', item.option || '별도 옵션 표시 없음'),
        el('p', 'meta', `담은 수량 ${item.quantity}개 · ${item.priceText || '가격 정보 없음'}`),
      );
      li.append(check, body);
      return li;
    }),
  );
  update();
}
$('#select-all').addEventListener('change', () => {
  selected = $('#select-all').checked ? new Set(draft.items.map((_, i) => i)) : new Set();
  $('#items')
    .querySelectorAll('input')
    .forEach((n, i) => (n.checked = selected.has(i)));
  update();
});
$('#consent').addEventListener('change', update);
$('#refresh').addEventListener('click', async () => {
  if (busy) return;
  $('#refresh').disabled = true;
  status('장바구니를 다시 읽고 있어요.');
  try {
    render(await chrome.runtime.sendMessage({ type: 'refresh', draftId }));
    status('목록을 다시 읽었어요.');
  } catch {
    status('원래 장바구니 탭에서 확장 프로그램을 다시 실행해주세요.', true);
  } finally {
    $('#refresh').disabled = false;
  }
});
async function request(path, options) {
  const response = await fetch(SERVICE_URL + path, {
    ...options,
    credentials: 'omit',
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || '서버 요청에 실패했습니다.');
    error.status = response.status;
    throw error;
  }
  return data;
}
async function history() {
  const all = await chrome.storage.local.get(null);
  const entries = Object.entries(all)
    .filter(([key]) => key.startsWith('share-'))
    .map(([, value]) => value)
    .sort((a, b) => b.createdAt - a.createdAt);
  const holder = $('#history');
  holder.replaceChildren();
  if (!entries.length) {
    holder.append(el('p', 'muted', '아직 만든 링크가 없어요.'));
    return;
  }
  for (const entry of entries) {
    const row = el('div', 'saved-entry');
    row.append(el('strong', '', entry.title));
    const link = el('a', 'link-value', entry.url);
    link.href = entry.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    row.append(
      link,
      el('span', 'small muted', `만료 ${new Date(entry.expiresAt).toLocaleString('ko-KR')}`),
    );
    const revoke = el('button', 'secondary', entry.revoked ? '회수됨' : '링크 회수');
    revoke.disabled = entry.revoked || Date.now() >= entry.expiresAt;
    revoke.addEventListener('click', async () => {
      if (revoke.dataset.confirm !== 'yes') {
        revoke.dataset.confirm = 'yes';
        revoke.textContent = '다시 누르면 링크를 회수합니다';
        return;
      }
      revoke.disabled = true;
      try {
        await fetchRevoke(entry);
        await chrome.storage.local.set({ ['share-' + entry.id]: { ...entry, revoked: true } });
        status('링크를 회수했어요. 더 이상 목록을 열 수 없습니다.');
        await history();
      } catch (e) {
        status(e.message, true);
        revoke.disabled = false;
      }
    });
    row.append(revoke);
    holder.append(row);
  }
}
async function fetchRevoke(entry) {
  const response = await fetch(`${entry.base}/api/shares/${entry.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${entry.token}` },
    credentials: 'omit',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('링크를 회수하지 못했습니다. 서버 연결과 권한을 확인해주세요.');
}
$('#create').addEventListener('click', async () => {
  busy = true;
  update();
  $('#refresh').disabled = true;
  status('공유 링크를 만들고 있어요.');
  try {
    const payload = validateShare({
        title: $('#title').value,
        items: draft.items.filter((_, i) => selected.has(i)),
      }),
      serialized = JSON.stringify(payload);
    let pending = (await chrome.storage.local.get(pendingKey))[pendingKey];
    if (!pending || pending.serialized !== serialized)
      pending = {
        serialized,
        token: Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join(''),
        key: crypto.randomUUID(),
      };
    await chrome.storage.local.set({ [pendingKey]: pending });
    const result = await request('/api/shares', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': pending.key,
        Authorization: `Bearer ${pending.token}`,
      },
      body: serialized,
    });
    await chrome.storage.local.set({
      ['share-' + result.id]: {
        ...result,
        title: payload.title,
        base: SERVICE_URL,
        token: pending.token,
      },
    });
    $('#share-url').value = result.url;
    $('#open-link').href = result.url;
    $('#result').hidden = false;
    $('#result').scrollIntoView({ behavior: 'smooth' });
    status('링크가 준비됐어요.');
    await history();
  } catch (e) {
    if (e.status === 410) await chrome.storage.local.remove(pendingKey);
    status(
      e.message.includes('fetch') || e.name === 'TimeoutError'
        ? '서버에 연결하지 못했습니다. 서버를 켜고 다시 시도해주세요. 같은 내용으로 재시도해도 링크가 중복 생성되지 않습니다.'
        : e.message,
      true,
    );
  } finally {
    busy = false;
    $('#refresh').disabled = false;
    update();
  }
});
$('#copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#share-url').value);
    status('링크를 복사했어요.');
  } catch {
    $('#share-url').select();
    status('공유 주소를 선택했어요. Ctrl+C 또는 ⌘C로 복사해주세요.');
  }
});
$('#local-notice').hidden = !SERVICE_URL.startsWith('http:');
$('#service').textContent = `저장 서버: ${new URL(SERVICE_URL).host}`;
$('#privacy').href = SERVICE_URL + '/privacy';
try {
  const record = draftId ? (await chrome.storage.session.get(draftId))[draftId] : null;
  render(
    record || { items: [], errors: ['쿠팡 장바구니 탭에서 확장 프로그램 아이콘을 눌러주세요.'] },
  );
  await history();
} catch {
  status('확장 프로그램 환경에서 열어주세요.', true);
}
