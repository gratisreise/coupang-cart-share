import { supportedBrowser } from '../shared/browser.js';
const app = document.querySelector('#app');
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const date = (t) =>
  new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Seoul',
  }).format(t);
function state(title, message, copy = false) {
  const box = el('section', 'state card');
  box.append(el('div', 'state-icon', '▤'), el('h1', '', title), el('p', 'muted', message));
  if (copy) {
    const btn = el('button', '', '링크 복사');
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        btn.textContent = '복사했어요';
      } catch {
        btn.textContent = '주소창의 링크를 복사해주세요';
      }
    });
    box.append(btn);
  }
  app.replaceChildren(box);
  app.setAttribute('aria-busy', 'false');
}
function home() {
  const hero = el('section', 'hero');
  hero.append(
    el('p', 'eyebrow', 'CARTS WORTH SHARING'),
    el('h1', '', '같이 고르고, 함께 담아요.'),
    el(
      'p',
      '',
      '내가 고른 물건과 옵션을 링크 하나로. 받는 사람은 설치나 로그인 없이 목록을 확인할 수 있어요.',
    ),
  );
  const grid = el('div', 'steps');
  [
    ['장바구니 읽기', 'PC Chrome에서 쿠팡 장바구니를 열고 담아봄 확장 프로그램을 실행하세요.'],
    [
      '고른 물건 공유하기',
      '공유할 상품을 선택하고 링크를 복사하세요. 생성한 링크는 7일 동안 유효해요.',
    ],
    [
      '같은 물건 확인하기',
      '링크를 받은 사람은 상품별로 쿠팡 페이지를 열어 옵션과 수량을 확인하고 직접 담아요.',
    ],
  ].forEach(([title, body], i) => {
    const c = el('section', 'card');
    c.append(el('span', 'step-number', String(i + 1)), el('h2', '', title), el('p', 'muted', body));
    grid.append(c);
  });
  const note = el(
    'p',
    'notice',
    '현재 버전은 상품 목록을 공유합니다. 쿠팡 장바구니에 자동으로 담기지는 않습니다.',
  );
  app.replaceChildren(hero, note, grid);
  app.setAttribute('aria-busy', 'false');
}
function render(share) {
  document.title = `${share.title} · 담아봄`;
  const hero = el('section', 'hero');
  hero.append(
    el('p', 'eyebrow', 'SHARED CART'),
    el('h1', '', share.title),
    el('p', '', `함께 고른 ${share.items.length}가지 물건을 확인해보세요.`),
  );
  const layout = el('div', 'layout'),
    content = el('section', ''),
    toolbar = el('div', 'toolbar');
  toolbar.append(
    el('h2', '', `공유한 물건 ${share.items.length}`),
    el('span', 'small muted', '옵션 · 수량 그대로'),
  );
  content.append(toolbar);
  const list = el('ul', 'items');
  for (const item of share.items) {
    const row = el('li', 'item');
    if (item.imageUrl) {
      const img = el('img', 'thumb');
      img.src = item.imageUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => img.replaceWith(el('div', 'thumb placeholder', '▤')), {
        once: true,
      });
      row.append(img);
    } else row.append(el('div', 'thumb placeholder', '▤'));
    const body = el('div', 'item-body');
    body.append(
      el('h3', '', item.name),
      el('p', 'option', item.option || '별도 옵션 정보 없음 · 쿠팡에서 확인해주세요'),
    );
    const meta = el('div', 'meta');
    meta.append(
      el('span', '', `담은 수량 ${item.quantity}개`),
      el(
        'span',
        'price',
        item.priceText ? `공유 당시 표시 가격 ${item.priceText}` : '가격은 쿠팡에서 확인',
      ),
    );
    body.append(meta);
    const link = el('a', 'button secondary', '쿠팡에서 보기');
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `${item.name} 쿠팡에서 보기 (새 탭)`);
    body.append(link);
    row.append(body);
    list.append(row);
  }
  content.append(list);
  const aside = el('aside', 'card aside');
  aside.append(el('span', 'badge', '설치 없이 목록 확인'), el('h2', '', '담기 전에 확인해주세요'));
  aside.querySelector('h2').style.marginTop = '24px';
  aside.append(
    el(
      'p',
      'muted',
      '상품마다 쿠팡 페이지를 열고 옵션과 수량을 확인한 뒤 직접 장바구니에 담아주세요.',
    ),
    el(
      'p',
      'notice',
      '이 목록은 공유 시점의 기록이에요. 가격·재고·배송 조건은 쿠팡에서 달라질 수 있어요.',
    ),
    el('hr', 'divider'),
    el('p', 'small muted', `공유일 ${date(share.createdAt)}`),
    el('p', 'small muted', `만료일 ${date(share.expiresAt)}`),
  );
  const copy = el('button', 'secondary', '이 링크 복사');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      copy.textContent = '링크를 복사했어요';
    } catch {
      copy.textContent = '주소창에서 복사해주세요';
    }
  });
  aside.append(copy);
  layout.append(content, aside);
  app.replaceChildren(hero, layout);
  app.setAttribute('aria-busy', 'false');
}
async function init() {
  const hints = navigator.userAgentData;
  if (
    !supportedBrowser({
      brands: hints?.brands,
      mobile: hints?.mobile,
      platform: hints?.platform,
      ua: navigator.userAgent,
      touchPoints: navigator.maxTouchPoints,
    })
  ) {
    state(
      'PC용 Google Chrome에서 열어주세요',
      '모바일 브라우저와 쿠팡 앱에서는 이 공유 장바구니를 이용할 수 없습니다.',
      true,
    );
    return;
  }
  if (location.pathname === '/') {
    home();
    return;
  }
  const id = location.pathname.split('/').at(-1);
  if (!/^[A-Za-z0-9_-]{32}$/.test(id)) {
    state(
      '공유 링크를 확인해주세요',
      '주소가 잘렸거나 올바르지 않습니다. 보낸 사람에게 링크를 다시 받아주세요.',
    );
    return;
  }
  try {
    const res = await fetch(`/api/shares/${encodeURIComponent(id)}`, {
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(12000),
    });
    const data = await res.json();
    if (!res.ok) {
      state(
        res.status === 410
          ? '이 링크는 더 이상 열 수 없어요'
          : res.status === 404
            ? '공유 링크를 찾을 수 없어요'
            : '목록을 열 수 없어요',
        data.error,
      );
      return;
    }
    render(data);
  } catch {
    state('서버에 연결하지 못했어요', '네트워크 연결을 확인한 뒤 새로고침해주세요.');
  }
}
init();
