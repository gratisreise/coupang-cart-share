// Kept self-contained so chrome.scripting can serialize this function.
export function extractCart() {
  if (location.hostname !== 'cart.coupang.com')
    return { items: [], errors: ['쿠팡 장바구니 페이지에서 실행해주세요.'] };
  const tidy = (v) => (v || '').replace(/\s+/g, ' ').trim();
  const rows = [...document.querySelectorAll('[id^="item_"]')].filter((r) =>
    /^item_\d+$/.test(r.id),
  );
  const countMatch = (document.body.innerText || document.body.textContent).match(
    /장바구니\s*\(\s*(\d+)\s*\)/,
  );
  const expected = countMatch ? Number(countMatch[1]) : null;
  const errors = [],
    items = [];
  if (expected === null)
    errors.push('장바구니 전체 개수를 확인하지 못했습니다. 페이지 로딩 후 다시 읽어주세요.');
  if (expected !== null && expected !== rows.length)
    errors.push(
      `장바구니 ${expected}개 중 ${rows.length}개 행만 확인했습니다. 페이지를 끝까지 확인한 뒤 다시 읽어주세요.`,
    );
  if (!rows.length)
    errors.push(
      expected === 0
        ? '장바구니가 비어 있습니다.'
        : '장바구니 상품을 찾지 못했습니다. 화면 구조가 변경되었을 수 있습니다.',
    );
  if (rows.length > 50)
    errors.push('한 번에 50개까지 지원합니다. 장바구니 상품 수를 줄인 뒤 다시 시도해주세요.');
  for (const [index, row] of rows.entries()) {
    const anchor = row.querySelector('[id="name"] a[href*="/vp/products/"]');
    const spans = anchor ? [...anchor.querySelectorAll('span')] : [];
    const name = tidy(spans[0]?.textContent || anchor?.textContent);
    const option = tidy(spans[1]?.textContent).replace(/^옵션\s*:\s*/, '');
    const qty = row.querySelector('input.cart-quantity-input');
    const quantity = qty ? Number(qty.value) : NaN;
    let url;
    try {
      url = new URL(anchor?.href);
    } catch {}
    if (
      !name ||
      !url ||
      !/^\d+$/.test(url.searchParams.get('vendorItemId') || '') ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99
    ) {
      errors.push(
        `${index + 1}번째 상품의 이름·판매 옵션·수량을 확인하지 못했습니다. 품절 여부와 옵션을 확인해주세요.`,
      );
      continue;
    }
    const price = tidy(row.querySelector('span[class*="twc-text-[20px]"]')?.textContent);
    items.push({
      name,
      option,
      quantity,
      url: url.href,
      imageUrl:
        row.querySelector('a[href*="/vp/products/"] img')?.currentSrc ||
        row.querySelector('img')?.src ||
        '',
      priceText: /^[\d,]+$/.test(price) ? `${price}원` : '',
    });
  }
  if (
    new Set(items.map((x) => new URL(x.url).searchParams.get('vendorItemId'))).size !== items.length
  )
    errors.push('같은 판매 옵션이 여러 행에 있습니다. 중복 수량을 확인해주세요.');
  return { items, errors, expected, readAt: Date.now() };
}
