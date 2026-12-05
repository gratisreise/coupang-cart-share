export const MAX_ITEMS = 50;
export const TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class InputError extends Error {}
function text(value, max, label, optional = false) {
  if (optional && (value === null || value === undefined || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new InputError(`${label}을 확인해주세요.`);
  return value.trim();
}
export function productUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new InputError('상품 링크가 올바르지 않습니다.');
  }
  if (
    url.protocol !== 'https:' ||
    !['www.coupang.com', 'coupang.com'].includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    !/^\/vp\/products\/\d+$/.test(url.pathname)
  )
    throw new InputError('쿠팡 상품 링크만 공유할 수 있습니다.');
  const clean = new URL(`https://www.coupang.com${url.pathname}`);
  for (const key of ['itemId', 'vendorItemId']) {
    const val = url.searchParams.get(key);
    if (val !== null) {
      if (!/^\d{1,24}$/.test(val)) throw new InputError('상품 옵션 식별자가 올바르지 않습니다.');
      clean.searchParams.set(key, val);
    }
  }
  return clean;
}
export function imageUrl(value) {
  if (!value) return '';
  try {
    const u = new URL(value);
    if (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      (u.hostname === 'coupangcdn.com' || u.hostname.endsWith('.coupangcdn.com'))
    )
      return u.href.slice(0, 2048);
  } catch {}
  return '';
}
export function validateShare(body) {
  if (!body || !Array.isArray(body.items) || !body.items.length || body.items.length > MAX_ITEMS)
    throw new InputError(`상품은 1~${MAX_ITEMS}개까지 공유할 수 있습니다.`);
  const seen = new Set();
  const items = body.items.map((item, i) => {
    if (!item || typeof item !== 'object') throw new InputError('상품 정보가 올바르지 않습니다.');
    const u = productUrl(text(item.url, 2048, '상품 링크'));
    const vendorItemId = u.searchParams.get('vendorItemId');
    if (!vendorItemId) throw new InputError(`${i + 1}번째 상품의 판매 옵션을 확인할 수 없습니다.`);
    if (seen.has(vendorItemId))
      throw new InputError('같은 판매 옵션이 중복되었습니다. 목록을 다시 읽어주세요.');
    seen.add(vendorItemId);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99)
      throw new InputError('수량은 1~99 사이의 정수여야 합니다.');
    return {
      productId: u.pathname.split('/').at(-1),
      vendorItemId,
      itemId: u.searchParams.get('itemId'),
      url: u.href,
      name: text(item.name, 300, '상품명'),
      option: text(item.option, 300, '옵션', true),
      quantity: item.quantity,
      priceText: text(item.priceText, 80, '가격', true),
      imageUrl: imageUrl(item.imageUrl),
    };
  });
  return { title: text(body.title, 80, '제목', true) || '함께 담고 싶은 물건', items };
}
