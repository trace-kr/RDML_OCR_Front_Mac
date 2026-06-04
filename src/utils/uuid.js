/**
 * HTTP(비보안 컨텍스트)에서도 안전하게 동작하는 UUID 생성 함수.
 * - Secure Context에서는 crypto.randomUUID() 사용
 * - 그 외 환경에서는 Math.random() + Date.now() 기반 fallback (에러 없이 동작)
 */
export function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const hex = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      s += '-';
    } else if (i === 14) {
      s += '4';
    } else if (i === 19) {
      s += hex[8 + ((Math.random() * 4) | 0)];
    } else {
      s += hex[(Math.random() * 16) | 0];
    }
  }
  return s;
}
