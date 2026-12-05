// Compatibility gate, not authentication. Browser identity can be spoofed.
export function supportedBrowser({
  brands = [],
  mobile,
  platform = '',
  ua = '',
  touchPoints = 0,
} = {}) {
  if (/Android|iPhone|iPad|iPod|Mobile|KAKAOTALK|NAVER|Instagram|FBAN|FBAV|; wv\)/i.test(ua))
    return false;
  if (/Edg\/|OPR\/|Whale\/|SamsungBrowser\//i.test(ua)) return false;
  if (/Macintosh/i.test(ua) && touchPoints > 1) return false;
  if (mobile !== false || !['Windows', 'macOS', 'Linux', 'Chrome OS'].includes(platform))
    return false;
  return (
    brands.some((b) => b.brand === 'Google Chrome') &&
    !brands.some((b) => /Edge|Opera|Whale/i.test(b.brand))
  );
}

export function supportedHeaders(headers) {
  const brands = [...String(headers['sec-ch-ua'] || '').matchAll(/"([^"]+)"\s*;\s*v="[^"]+"/g)].map(
    (m) => ({ brand: m[1] }),
  );
  return supportedBrowser({
    brands,
    mobile: headers['sec-ch-ua-mobile'] === '?0' ? false : true,
    platform: String(headers['sec-ch-ua-platform'] || '').replaceAll('"', ''),
    ua: headers['user-agent'] || '',
  });
}
