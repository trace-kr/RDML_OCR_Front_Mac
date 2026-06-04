/**
 * API `/api/v1/images` 가 반환하는 상대 경로(예: code/1_01012345678_0.jpg)를
 * 브라우저에서 요청 가능한 URL로 변환합니다. (verify-page.mdc: encodeURIComponent)
 *
 * @param {string} relativePath
 * @returns {string} `/uploads/...` 또는 빈 문자열
 */
export function getUploadsImageUrl(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return '';
  const safePath = relativePath.split('/').map(encodeURIComponent).join('/');
  return `/uploads/${safePath}`;
}

/**
 * 문자열 경로(상대) 또는 Blob/File → 로드용 src URL
 * @param {string|Blob|File|null|undefined} img
 */
export function getImageUrl(img) {
  if (!img) return '';
  if (typeof img !== 'string') return URL.createObjectURL(img);
  return getUploadsImageUrl(img);
}

/**
 * 규격 파일명 [no]_[phone]_[index].ext 에서 이미지 슬롯(0~4).
 * - 1~5 표기: _1.jpg -> slot 0, _2.jpg -> slot 1
 * - 0~4 표기(레거시): 그대로 slot 사용
 * 세그먼트가 3개 미만이거나 마지막 토큰이 위 규칙에 맞지 않으면 null.
 */
export function parseReceiptFilenameSlotIndex(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  try {
    const nameOnly = relativePath.split('/').pop().split('\\').pop();
    const base = (nameOnly || '').split('.')[0];
    const parts = String(base).split('_');
    if (parts.length < 3) return null;
    const v = parseInt(parts[parts.length - 1], 10);
    if (Number.isNaN(v)) return null;
    // 운영 파일명 기본: 1-based index
    if (v >= 1 && v <= 5) return v - 1;
    // 레거시 호환: 0-based index
    if (v >= 0 && v <= 4) return v;
    return null;
  } catch {
    return null;
  }
}

/**
 * 동일 접수에 묶인 경로들을 슬롯(파일명 끝 인덱스) 오름차순으로 정렬.
 * 문자열 localeCompare만 쓰면 전화번호·경로 차이로 _2 / _3 순서가 어긋날 수 있음.
 */
export function sortReceiptImagePaths(paths) {
  if (!Array.isArray(paths) || paths.length < 2) return paths ? [...paths] : [];
  return [...paths].sort((a, b) => {
    const sa = parseReceiptFilenameSlotIndex(a);
    const sb = parseReceiptFilenameSlotIndex(b);
    if (sa != null && sb != null && sa !== sb) return sa - sb;
    if (sa != null && sb == null) return -1;
    if (sa == null && sb != null) return 1;
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  });
}

/**
 * 뷰어에서 imgIndex 번째 파일에 대응하는 DB 컬럼 ocr_result_1~5 의 번호(1-based).
 */
export function getOcrResultColumnNumber(imageFiles, imgIndex) {
  const path = imageFiles?.[imgIndex];
  const slot = path != null ? parseReceiptFilenameSlotIndex(path) : null;
  if (slot != null) return slot + 1;
  const i = Number(imgIndex) || 0;
  return Math.min(5, Math.max(1, i + 1));
}
