/**
 * 캠페인 규칙 sms_number(문자전송번호) 등록 단어가 매장명·품목명·OCR 원문에 포함되면 무조건 승인.
 */
export function hasBypassApproval(bypassKeywords, ctx = {}) {
  const keys = (bypassKeywords || [])
    .map((k) => String(k ?? '').trim())
    .filter(Boolean);
  if (!keys.length) return false;

  const compact = (s) => String(s ?? '').replace(/\s/g, '');
  const storeStr =
    ctx.storeName != null && String(ctx.storeName).trim() !== ''
      ? ctx.storeName
      : ctx.store;
  const storeC = compact(storeStr);

  const raw = String(ctx.rawText ?? '');
  const rawC = compact(raw);

  for (const k of keys) {
    const kc = compact(k);
    if (!kc) continue;
    if (raw.includes(k) || rawC.includes(kc)) return true;
    if (storeC.includes(kc)) return true;
    for (const it of ctx.items || []) {
      if (compact(it?.name).includes(kc)) return true;
    }
  }
  return false;
}
