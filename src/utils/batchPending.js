/**
 * 일괄 분석(OCR+AI) 대상 여부: completed_list + 접수 목록(status) 기준.
 */
function normalizeItems(entry) {
  if (!entry || typeof entry !== 'object') return [];
  let items = entry.items;
  if (Array.isArray(items)) return items;
  const raw = entry.items_json;
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw || '[]');
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** receipts.ocr_result_1~5 중 하나라도 비어 있지 않으면 true (null/undefined/빈 문자열은 없음으로 간주) */
function hasAnyOcrResultSlot(receipt) {
  if (!receipt || typeof receipt !== 'object') return false;
  for (let i = 1; i <= 5; i++) {
    const v = receipt[`ocr_result_${i}`];
    if (v == null) continue;
    if (typeof v === 'string') {
      if (v.trim() !== '') return true;
    } else {
      return true;
    }
  }
  return false;
}

/**
 * @param {boolean} [hasImage=true] — `imageMap` 기준 해당 접수 ID에 매칭된 이미지 파일이 1장 이상일 때 true
 * @returns {{ pending: boolean, reasons: string[] }}
 */
export function getBatchPendingReasons(receipt, completedEntry, hasImage = true) {
  const reasons = [];

  if (!hasImage) {
    return { pending: false, reasons: ['이미지 없음'] };
  }

  // 1. 결과 행 없음 → 미분석
  if (!completedEntry) {
    reasons.push('미분석(결과 없음)');
    return { pending: true, reasons };
  }

  // 2. 검수 확정 — 반려는 항상 제외 / 승인은 OCR 슬롯이 비었을 때만 재분석 대상
  const ip = completedEntry.is_pass;

  if (ip === '반려') {
    return { pending: false, reasons: [] };
  }

  if (ip === '승인') {
    if (!hasAnyOcrResultSlot(receipt)) {
      reasons.push('승인됨 & OCR 결과 누락');
      return { pending: true, reasons };
    }
    return { pending: false, reasons: [] };
  }

  // 3. 미확정 건만: 품목 누락·대기 상태 등 판별
  const items = normalizeItems(completedEntry);
  if (!items.length) {
    reasons.push('items_json 비어 있음');
    return { pending: true, reasons };
  }

  const st = receipt?.status;
  if (
    st === 'WAITING' ||
    st === 'READY' ||
    st === 'PENDING' ||
    st === 'SAVED'
  ) {
    reasons.push(`접수 status=${st}`);
    return { pending: true, reasons };
  }

  if (ip === '대기' || ip === '' || ip == null) {
    reasons.push('is_pass 대기');
    return { pending: true, reasons };
  }

  return { pending: false, reasons: [] };
}

export function summarizePendingReasons(receiptList, completedData, imageMap = {}) {
  const agg = {};
  for (const r of receiptList) {
    const hasImage = (imageMap[String(r.id)] || []).length > 0;
    const { pending, reasons } = getBatchPendingReasons(
      r,
      completedData[r.id],
      hasImage
    );
    if (!pending) continue;
    for (const x of reasons) {
      agg[x] = (agg[x] || 0) + 1;
    }
  }
  return agg;
}
