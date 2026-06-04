/**
 * 캠페인 등록 키워드 규칙과 동일한 방식으로 "인정 대상 품목" 판별·합산 (ocr_engine.item_matches_campaign_keywords 와 동일 compact + includes)
 */

export function compactForKeywordMatch(s) {
  return String(s ?? '')
    .replace(/\s/g, '')
    .replace(/\u3000/g, '');
}

function normalizeForTokenMatch(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/\u3000/g, ' ')
    .replace(/[()[\]{}.,:/+*'"`~!@#$%^&?_=-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeName(name) {
  const n = normalizeForTokenMatch(name);
  if (!n) return [];
  return n.split(' ').filter(Boolean);
}

// 품목명이 할인/쿠폰/프로모션 라인인 경우 대상에서 제외
function isPromotionLikeLine(name) {
  const n = compactForKeywordMatch(name).toLowerCase();
  if (!n) return true;
  const deny = [
    '할인',
    '쿠폰',
    '행사',
    '덤',
    '증정',
    '포인트',
    '적립',
    '에누리',
    '번들',
    '농할',
    'm+n',
  ];
  return deny.some((w) => n.includes(w));
}

// 비상품/잡음 라인 제외 (너무 짧음, 숫자/기호 위주 등)
function looksLikeValidProductName(name) {
  const raw = String(name ?? '').trim();
  if (!raw) return false;
  if (raw.length <= 2) return false;
  const compact = compactForKeywordMatch(raw);
  if (!compact) return false;
  const hasKorean = /[가-힣]/.test(compact);
  const hasAlpha = /[a-zA-Z]/.test(compact);
  if (!hasKorean && !hasAlpha) return false;
  return true;
}

export function keywordMatchName(name, keywords) {
  // 4) 할인/프로모션 라인 제외
  if (isPromotionLikeLine(name)) return false;
  // 5) 비상품/잡음 라인 제외
  if (!looksLikeValidProductName(name)) return false;

  const compact = compactForKeywordMatch(name);
  if (!compact) return false;
  const compactLower = compact.toLowerCase();
  const tokens = tokenizeName(name);

  return (keywords || []).some((k) => {
    const ck = compactForKeywordMatch(k).toLowerCase();
    if (!ck) return false;

    // 1) 1자 키워드만 제외 (2글자 키워드: 테라/진로 등은 허용)
    if (ck.length <= 1) return false;

    // 2) 3~4자 키워드: 토큰 단위 정확 매칭(경계 기반)만 허용
    if (ck.length <= 4) {
      return tokens.some((t) => t === ck);
    }

    // 3) 5자 이상 키워드: 기존 compact includes 허용
    return compactLower.includes(ck);
  });
}

/**
 * 인정 금액 합산에 포함할 품목인지.
 * - 키워드 규칙이 하나라도 있으면: 상품명이 키워드와 일치할 때만 (저장된 is_target 무시)
 * - 키워드가 없으면: 서버/검수자가 둔 is_target·forceTarget (하위 호환)
 */
export function itemCountsForCampaignTotal(item, keywords) {
  if (typeof item?.is_target === 'boolean') return item.is_target;
  if (typeof item?.forceTarget === 'boolean') return item.forceTarget;
  const kw = keywords || [];
  if (kw.length > 0) return keywordMatchName(item?.name, kw);
  return false;
}

export function sumCampaignRecognizedAmount(items, keywords) {
  return (items ?? [])
    .filter((it) => itemCountsForCampaignTotal(it, keywords))
    .reduce((acc, it) => acc + (Number(it?.total) || 0), 0);
}

/**
 * 문자전송 bypass가 성립했고 인정합계가 0/미정이면 캠페인 목표금액으로 보정.
 */
export function normalizeTargetSumWithBypass(rawSum, hasBypass, targetAmount) {
  const sum = Number(rawSum) || 0;
  const amt = Number(targetAmount) || 0;
  if (hasBypass && sum <= 0 && amt > 0) return amt;
  return sum;
}

/**
 * 키워드 규칙이 있을 때 품목의 대상 플래그를 규칙에만 맞춤 (체크박스·합계·저장 일관성)
 */
export function applyKeywordTargetFlagsToItems(items, keywords) {
  const kw = keywords || [];
  return (items ?? []).map((it) => {
    if (typeof it?.is_target === 'boolean') {
      return { ...it, forceTarget: it.is_target, targetLocked: false };
    }
    const match = kw.length > 0 ? keywordMatchName(it?.name, kw) : !!it?.forceTarget;
    return { ...it, is_target: match, forceTarget: match, targetLocked: false };
  });
}
