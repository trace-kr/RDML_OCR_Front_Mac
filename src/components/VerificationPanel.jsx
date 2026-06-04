import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { hasBypassApproval } from '../utils/bypassApproval';
import {
  keywordMatchName,
  sumCampaignRecognizedAmount,
  applyKeywordTargetFlagsToItems,
  itemCountsForCampaignTotal,
  normalizeTargetSumWithBypass,
} from '../utils/campaignTargetItems';
import { 
  CheckCircle, RefreshCw, Loader2, AlertCircle, AlertTriangle, 
  Info, Save, Trash2, XCircle, Search, Hash, Plus 
} from 'lucide-react';

/**
 * [우측 섹션] 영수증 검증 및 승인/반려 (Props만 사용, verify-page.mdc)
 * 부모에서 formState/onApprove/onReject 주입 시 낙관적 업데이트 연동
 */
export default function VerificationPanel({
  selectedResult,
  selectedItem: selectedItemProp,
  formState: formStateProp,
  setFormState: setFormStateProp,
  onVerify,
  onReverify,
  onApprove,
  /** 검증 반려 버튼 / R 단축키 — 모달 오픈용 (검수 작업장) */
  onRequestReject,
  /** 레거시: 직접 반려 API 호출 (미사용 시 생략) */
  onReject,
  rejectInputRef,
  onItemChange: onItemChangeProp,
  isTargetItem: isTargetItemProp,
  activeRules = { keywords: [], targetAmount: 0, bypassKeywords: [] },
  onRefresh,
  reverifyLoading = false,
  rejectSubmitting = false,
}) {
  const selectedItem = selectedResult ?? selectedItemProp;
  const isControlled = formStateProp != null && setFormStateProp != null;

  const [isProcessing, setIsProcessing] = useState(false);
  const [form, setForm] = useState({
    store_name: '', biz_no: '', store_address: '', approval_no: '', pos_no: '', date: '',
    total_amt: 0, items: [], memo: ''
  });
  const [searchResults, setSearchResults] = useState([]);
  const [activeSearchIndex, setActiveSearchIndex] = useState(null);
  /** 키워드 해당 품목만 ITEM DETAILS에 표시 (기본: 키워드가 있으면 true) */
  const [showOnlyTargetItems, setShowOnlyTargetItems] = useState(true);

  const formState = isControlled ? formStateProp : form;
  const setFormState = isControlled ? setFormStateProp : setForm;

  useEffect(() => {
    if (!isControlled && selectedItem) {
      const saved = selectedItem.savedData || {};
      const base = selectedItem;
      const processedItems = (saved.items || base.items || []).map((it) => {
        const qty = Number(it.qty) || 1;
        const price = Number(it.price) || 0;
        const total =
          it.total != null && it.total !== ''
            ? Number(it.total)
            : price * qty;
        const is_target = it.is_target === true || it.forceTarget === true;
        return {
          ...it,
          qty,
          price,
          total: Number.isFinite(total) ? total : 0,
          is_target,
          forceTarget: is_target,
          targetLocked: false,
        };
      });
      const kw = activeRules.keywords || [];
      const items = applyKeywordTargetFlagsToItems(processedItems, kw);
      setForm({
        store_name: saved.store_name || base.store_name || '',
        biz_no: saved.biz_no || base.biz_no || '',
        store_address: saved.store_address || base.store_address || '',
        approval_no: saved.approval_no || base.approval_no || '',
        pos_no: saved.pos_no || base.pos_no || '',
        date: saved.date || base.date || '',
        total_amt: saved.total_amt || base.total_amt || 0,
        items,
        memo: saved.memo || base.memo || ''
      });
    }
  }, [selectedItem, isControlled, activeRules]);

  const isTarget = (item) => {
    if (typeof isTargetItemProp === 'function') return isTargetItemProp(item);
    return itemCountsForCampaignTotal(item, activeRules.keywords || []);
  };

  /** 문자전송 bypass 판정용 — pos·지점(매장명) 없으면 hasBypassApproval 이 항상 false */
  const bypassCtx = (fs) => ({
    store: fs.store ?? fs.store_name,
    storeName: fs.store_name ?? fs.store,
    posNo: fs.pos_no,
    storeCode: fs.store_name ?? fs.store,
    items: fs.items ?? [],
    rawText: fs.raw_text ?? '',
  });

  const currentTargetSum = sumCampaignRecognizedAmount(
    formState?.items ?? form.items,
    activeRules.keywords || [],
  );
  const fs = formState ?? form;
  const hasBypassPanel = hasBypassApproval(
    activeRules.bypassKeywords || [],
    bypassCtx(fs),
  );
  const effectiveCurrentTargetSum = normalizeTargetSumWithBypass(
    currentTargetSum,
    hasBypassPanel,
    activeRules.targetAmount ?? 0,
  );
  const isTargetPass =
    hasBypassPanel || effectiveCurrentTargetSum >= (activeRules.targetAmount ?? 0);

  const handleFieldChange = (field, value) => {
    if (isControlled) {
      if (field === 'memo') {
        setFormState((prev) => ({ ...prev, memo: value }));
        return;
      }
      setFormState((prev) => {
        const next = { ...prev, [field]: value };
        if (field === 'store_name') next.store = value;
        const kw = activeRules.keywords || [];
        const rawItems = next.items ?? [];
        const items = kw.length ? applyKeywordTargetFlagsToItems(rawItems, kw) : rawItems;
        const sum = sumCampaignRecognizedAmount(items, kw);
        const hb = hasBypassApproval(activeRules.bypassKeywords || [], bypassCtx(next));
        const amt = activeRules.targetAmount ?? 0;
        const finalSum = normalizeTargetSumWithBypass(sum, hb, amt);
        const pass = hb || finalSum >= amt;
        const memoNext = hb ? '문자전송번호 확인됨' : pass ? '' : '금액 부족';
        return { ...next, items, targetSum: finalSum, isPass: pass, memo: memoNext };
      });
      return;
    }
    setForm({ ...form, [field]: value });
  };

  const handleItemChange = (idx, field, value) => {
    if (typeof onItemChangeProp === 'function') {
      onItemChangeProp(idx, field, value);
      return;
    }
    const items = (formState ?? form).items ?? [];
    const newItems = items.map((row, i) => (i === idx ? { ...row } : row));
    const cur = newItems[idx];
    if (!cur) return;
    if (field === 'price') cur.price = parseInt(String(value).replace(/,/g, ''), 10) || 0;
    else if (field === 'qty') cur.qty = parseInt(String(value), 10) || 1;
    else if (field === 'total') cur.total = parseInt(String(value).replace(/,/g, ''), 10) || 0;
    else if (field === 'is_target') {
      if ((activeRules.keywords || []).length > 0) {
        const match = keywordMatchName(cur.name, activeRules.keywords);
        cur.is_target = !!match;
        cur.forceTarget = !!match;
        cur.targetLocked = false;
      } else {
        cur.is_target = !!value;
        cur.forceTarget = cur.is_target;
        cur.targetLocked = true;
      }
    } else if (field === 'name') {
      cur.name = value;
      cur.targetLocked = false;
      const match = keywordMatchName(cur.name, activeRules.keywords || []);
      cur.is_target = !!match;
      cur.forceTarget = cur.is_target;
    } else cur[field] = value;
    if (field !== 'total') {
      cur.total = (Number(cur.price) || 0) * (Number(cur.qty) || 1);
    }
    const kw = activeRules.keywords || [];
    const synced = kw.length ? applyKeywordTargetFlagsToItems(newItems, kw) : newItems;
    const sum = sumCampaignRecognizedAmount(synced, kw);
    const amt = activeRules.targetAmount ?? 0;
    const hb = hasBypassApproval(
      activeRules.bypassKeywords || [],
      bypassCtx(formState ?? form),
    );
    const finalSum = normalizeTargetSumWithBypass(sum, hb, amt);
    const pass = hb || finalSum >= amt;
    const memoNext = hb ? '문자전송번호 확인됨' : pass ? '' : '금액 부족';
    if (isControlled) {
      setFormState((prev) => ({ ...prev, items: synced, targetSum: finalSum, isPass: pass, memo: memoNext }));
    } else {
      setForm({ ...form, items: synced, targetSum: finalSum, isPass: pass, memo: memoNext });
    }
  };

  const handleAddItem = () => {
    const row = {
      name: '',
      price: 0,
      qty: 1,
      total: 0,
      is_target: false,
      forceTarget: false,
      targetLocked: false,
    };
    if (isControlled) {
      setFormState((prev) => {
        const next = [...(prev.items ?? []), row];
        const kw = activeRules.keywords || [];
        const synced = kw.length ? applyKeywordTargetFlagsToItems(next, kw) : next;
        const sum = sumCampaignRecognizedAmount(synced, kw);
        const amt = activeRules.targetAmount ?? 0;
        const hb = hasBypassApproval(activeRules.bypassKeywords || [], bypassCtx(prev));
        const finalSum = normalizeTargetSumWithBypass(sum, hb, amt);
        const pass = hb || finalSum >= amt;
        const memoNext = hb ? '문자전송번호 확인됨' : pass ? '' : '금액 부족';
        return { ...prev, items: synced, targetSum: finalSum, isPass: pass, memo: memoNext };
      });
    } else {
      const next = [...((form ?? {}).items ?? []), row];
      const kw = activeRules.keywords || [];
      const synced = kw.length ? applyKeywordTargetFlagsToItems(next, kw) : next;
      const sum = sumCampaignRecognizedAmount(synced, kw);
      const amt = activeRules.targetAmount ?? 0;
      const hb = hasBypassApproval(activeRules.bypassKeywords || [], bypassCtx(form));
      const finalSum = normalizeTargetSumWithBypass(sum, hb, amt);
      const pass = hb || finalSum >= amt;
      const memoNext = hb ? '문자전송번호 확인됨' : pass ? '' : '금액 부족';
      setForm({ ...form, items: synced, targetSum: finalSum, isPass: pass, memo: memoNext });
    }
  };

  const handleRemoveItem = (realIdx) => {
    const rawNext = ((formState ?? form).items ?? []).filter((_, i) => i !== realIdx);
    const kw = activeRules.keywords || [];
    const next = kw.length ? applyKeywordTargetFlagsToItems(rawNext, kw) : rawNext;
    const targetSum = sumCampaignRecognizedAmount(next, kw);
    const amt = activeRules.targetAmount ?? 0;
    if (isControlled) {
      setFormState((prev) => {
        const hb = hasBypassApproval(activeRules.bypassKeywords || [], {
          ...bypassCtx(prev),
          items: next,
        });
        const finalSum = normalizeTargetSumWithBypass(targetSum, hb, amt);
        const pass = hb || finalSum >= amt;
        const memoNext = hb ? '문자전송번호 확인됨' : pass ? '' : '금액 부족';
        return {
          ...prev,
          items: next,
          targetSum: finalSum,
          isPass: pass,
          memo: memoNext,
        };
      });
    } else {
      const hb = hasBypassApproval(activeRules.bypassKeywords || [], {
        ...bypassCtx(form),
        items: next,
      });
      const finalSum = normalizeTargetSumWithBypass(targetSum, hb, amt);
      const pass = hb || finalSum >= amt;
      const memoNext = hb ? '문자전송번호 확인됨' : pass ? '' : '금액 부족';
      setForm({ ...form, items: next, targetSum: finalSum, isPass: pass, memo: memoNext });
    }
  };

  // 마스터 상품 데이터 검색
  const searchMaster = async (idx, query) => {
    if (!query || query.length < 2) return;
    setActiveSearchIndex(idx);
    try {
      const res = await axios.get(`/api/v1/master/search?q=${query}&type=product`);
      if (res.data.success) setSearchResults(res.data.data);
    } catch (e) { console.error("Master search error", e); }
  };

  // 마스터 데이터 적용
  const applyMaster = (product) => {
    if (activeSearchIndex === null) return;
    const idx = activeSearchIndex;
    if (typeof onItemChangeProp === 'function') {
      onItemChangeProp(idx, 'name', product.name);
      onItemChangeProp(idx, 'price', product.price);
      onItemChangeProp(idx, 'barcode', product.barcode || '');
      setSearchResults([]);
      setActiveSearchIndex(null);
      return;
    }
    const newItems = [...((formState ?? form).items ?? [])];
    const q = newItems[idx].qty || 1;
    newItems[idx] = {
      ...newItems[idx],
      name: product.name,
      barcode: product.barcode,
      price: product.price,
      total: product.price * q,
    };
    const kw = activeRules.keywords || [];
    const synced = kw.length ? applyKeywordTargetFlagsToItems(newItems, kw) : newItems;
    const sum = sumCampaignRecognizedAmount(synced, kw);
    const amt = activeRules.targetAmount ?? 0;
    const hb = hasBypassApproval(activeRules.bypassKeywords || [], {
      ...bypassCtx(formState ?? form),
      items: synced,
    });
    const finalSum = normalizeTargetSumWithBypass(sum, hb, amt);
    const pass = hb || finalSum >= amt;
    const memoNext = hb ? '문자전송번호 확인됨' : pass ? '' : '금액 부족';
    if (isControlled) {
      setFormState((prev) => ({ ...prev, items: synced, targetSum: finalSum, isPass: pass, memo: memoNext }));
    } else {
      setForm({ ...form, items: synced, targetSum: finalSum, isPass: pass, memo: memoNext });
    }
    setSearchResults([]);
    setActiveSearchIndex(null);
  };

  const handleReVerify = async () => {
    if (!selectedItem || !selectedItem.imageFiles?.length) return;
    if (typeof onReverify === 'function') { onReverify(); return; }
    if (!confirm("네이버 OCR API를 사용하여 다시 판독하시겠습니까?")) return;
    const filenames = selectedItem.imageFiles;
    if (!filenames.length) {
      alert("재분석 실패: 이미지 경로를 찾을 수 없습니다.");
      return;
    }
    setIsProcessing(true);
    try {
      const res = await axios.post('/api/v1/verify_local', {
        filenames,
        id: selectedItem.id,
        force_ocr: true
      });
      if (res.data.success && onRefresh) { onRefresh(); alert("재분석이 완료되었습니다."); }
    } catch (e) {
      const msg = e.response?.data?.detail ?? e.response?.data?.error ?? e.message ?? "네트워크 오류";
      alert("재분석 실패: " + (typeof msg === "string" ? msg : String(msg)));
    } finally { setIsProcessing(false); }
  };

  const handleAction = async (type) => {
    if (!selectedItem) return;
    if (type === 'APPROVE' && typeof onApprove === 'function') { onApprove(); return; }
    if (type === 'REJECT' && typeof onRequestReject === 'function') {
      onRequestReject();
      return;
    }
    if (type === 'REJECT' && typeof onReject === 'function') {
      onReject();
      return;
    }

    let finalIsPass = '대기';
    if (type === 'APPROVE') finalIsPass = '승인';
    if (type === 'REJECT') {
      const reason = prompt("반려 사유를 입력하세요:", (formState?.memo ?? form.memo) || "영수증 정보 불일치");
      if (reason === null) return;
      handleFieldChange('memo', reason);
      finalIsPass = '반려';
    }

    const payload = {
      id: selectedItem.id,
      campaign_id: selectedItem.campaign_id,
      name: selectedItem.name,
      phone: selectedItem.phone,
      ...(formState ?? form),
      targetSum: effectiveCurrentTargetSum,
      isPass: finalIsPass,
      memo: (formState ?? form).memo
    };

    try {
      const url = type === 'SAVE' ? '/api/v1/verification/save_temp' : '/api/v1/save';
      const res = await axios.post(url, payload);
      if (res.data.success && onRefresh) { onRefresh(); alert(type === 'SAVE' ? "임시 저장되었습니다." : "처리가 완료되었습니다."); }
    } catch (e) { alert("저장 실패"); }
  };

  if (!selectedItem) {
    return (
      <div className="flex h-full min-h-0 w-full min-w-0 flex-col items-center justify-center overflow-hidden bg-slate-50 text-sm font-bold uppercase tracking-widest text-slate-400">
        Select item to verify
      </div>
    );
  }

  const savedMemoText = selectedItem.savedData?.memo ?? '';
  const isDuplicateAutoReject =
    selectedItem.savedData?.is_pass === '반려' &&
    (savedMemoText.startsWith('자동 반려 -') || savedMemoText.includes('와 동일한 영수증'));

  return (
    <div className="relative z-30 flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden overscroll-none bg-white shadow-2xl">
      {(isProcessing || reverifyLoading || rejectSubmitting) && (
        <div
          className="absolute inset-0 z-[80] bg-white/75 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 px-6 text-center pointer-events-auto"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <Loader2 className="w-12 h-12 text-blue-600 animate-spin shrink-0" />
          <p className="text-sm font-black text-slate-800">
            {rejectSubmitting && !isProcessing && !reverifyLoading
              ? '반려 저장 중입니다…'
              : '재분석 중입니다…'}
          </p>
          {!rejectSubmitting && (
            <p className="text-xs text-slate-500 leading-relaxed max-w-[240px]">
              Naver OCR + AI 처리 중입니다. 기존 입력은 유지되며, 완료 후 결과만 갱신됩니다.
            </p>
          )}
        </div>
      )}
      {/* 상단 헤더 */}
      <div className="p-4 border-b bg-green-50 flex justify-between items-center gap-2 shrink-0 flex-wrap">
        <div className="flex flex-col gap-2 min-w-0">
          <h2 className="font-bold text-lg text-green-900 flex items-center gap-2">
            <CheckCircle size={20}/> 검증 패널
          </h2>
          {!selectedItem.savedData ? (
            <span className="inline-flex w-fit px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide bg-slate-200 text-slate-700 border border-slate-300">
              대기 (미처리)
            </span>
          ) : selectedItem.savedData.is_pass === '승인' ? (
            <span className="inline-flex w-fit px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide bg-blue-100 text-blue-800 border border-blue-200">
              승인 완료
            </span>
          ) : selectedItem.savedData.is_pass === '반려' ? (
            <span className="inline-flex w-fit px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide bg-red-100 text-red-800 border border-red-200">
              반려됨
            </span>
          ) : (
            <span className="inline-flex w-fit px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide bg-slate-200 text-slate-700 border border-slate-300">
              대기 (미처리)
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleReVerify}
          disabled={isProcessing || reverifyLoading || rejectSubmitting}
          className="bg-white border border-green-300 text-green-700 px-2 py-1.5 rounded text-xs font-bold hover:bg-green-100 flex items-center gap-1 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {(isProcessing || reverifyLoading) ? <Loader2 size={12} className="animate-spin"/> : <RefreshCw size={12}/>} 재분석
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain bg-slate-50 p-4 space-y-4">
        {/* 시스템 자동 반려: 승인번호 중복 (verify_local / results 저장 시) */}
        {isDuplicateAutoReject && (
          <div
            className="rounded-xl border-2 border-amber-500 bg-amber-50 px-4 py-3 shadow-md ring-2 ring-amber-200/80"
            role="alert"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="shrink-0 text-amber-600 mt-0.5" size={22} strokeWidth={2.5} aria-hidden />
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-black text-amber-900 leading-snug">
                  시스템에 의해 중복 영수증으로 판별되었습니다
                </p>
                <p className="text-xs font-semibold text-amber-800/90 break-words">
                  {savedMemoText || (formState ?? form).memo || '사유 참조'}
                </p>
              </div>
            </div>
          </div>
        )}
        {/* 반려 정보 표시 (수동 반려 등) */}
        {selectedItem.savedData?.is_pass === '반려' && !isDuplicateAutoReject && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded text-sm font-bold flex items-center gap-2 animate-pulse">
            <AlertCircle size={16} className="shrink-0"/>
            <span>⛔ 반려됨 - {(formState ?? form).memo || '사유 미기재'}</span>
          </div>
        )}

        {/* 영수증 기본 정보 섹션 */}
        <div className="bg-white p-4 rounded-xl shadow-sm border space-y-3">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Receipt Information</div>
          <div className="grid grid-cols-2 gap-2">
            <input className="border p-2 text-sm rounded-lg outline-none focus:ring-2 focus:ring-blue-500" placeholder="매장명" value={(formState ?? form).store_name ?? (formState ?? form).store ?? ''} onChange={e => handleFieldChange('store_name', e.target.value)} />
            <input className="border p-2 text-sm rounded-lg outline-none focus:ring-2 focus:ring-blue-500" placeholder="사업자번호" value={(formState ?? form).biz_no ?? ''} onChange={e => handleFieldChange('biz_no', e.target.value)} />
          </div>
          <input className="w-full border p-2 text-sm rounded-lg outline-none focus:ring-2 focus:ring-blue-500" placeholder="매장 주소" value={(formState ?? form).store_address ?? ''} onChange={e => handleFieldChange('store_address', e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <input className={`border p-2 text-sm rounded-lg font-mono outline-none focus:ring-2 focus:ring-blue-500 ${!(formState ?? form).approval_no ? 'bg-red-50 border-red-200' : ''}`} placeholder="승인번호 (필수)" value={(formState ?? form).approval_no ?? ''} onChange={e => handleFieldChange('approval_no', e.target.value)} />
            <input className="border p-2 text-sm rounded-lg outline-none focus:ring-2 focus:ring-blue-500" placeholder="거래일시" value={(formState ?? form).date ?? ''} onChange={e => handleFieldChange('date', e.target.value)} />
          </div>
          <div className="flex items-center gap-2 border p-2 rounded-lg bg-slate-50/80 focus-within:ring-2 focus-within:ring-blue-500">
            <Hash size={16} className="text-slate-400 shrink-0" aria-hidden />
            <input className="flex-1 text-sm bg-transparent outline-none font-mono" placeholder="POS 번호" value={(formState ?? form).pos_no ?? ''} onChange={e => handleFieldChange('pos_no', e.target.value)} />
          </div>
        </div>

        {/* 캠페인 목표 달성 현황 */}
        <div className={`border-2 rounded-2xl p-4 shadow-sm transition-colors ${isTargetPass ? 'bg-blue-50 border-blue-200' : 'bg-red-50 border-red-100'}`}>
          <div className="flex justify-between items-center mb-3">
            <h3 className={`text-sm font-black flex items-center gap-2 ${isTargetPass ? 'text-blue-800' : 'text-red-800'}`}>
              <Info size={16}/> 인정 금액 합계
            </h3>
            <span className="text-[10px] font-bold text-slate-400">목표: {activeRules.targetAmount.toLocaleString()}원</span>
          </div>
          <div className="flex items-end justify-between border-b-2 pb-2 mb-3" style={{borderColor: isTargetPass ? '#bfdbfe' : '#fecaca'}}>
            <span className={`text-3xl font-black font-mono ${isTargetPass ? 'text-blue-600' : 'text-red-500'}`}>
              {effectiveCurrentTargetSum.toLocaleString()}
            </span>
            <span className={`text-xs font-bold ${isTargetPass ? 'text-blue-400' : 'text-red-300'}`}>KRW</span>
          </div>
          <textarea
            ref={rejectInputRef}
            className="w-full bg-white/50 border border-slate-200 p-2 rounded-lg text-xs outline-none focus:bg-white resize-none"
            placeholder="비고 또는 반려 사유 (R: 반려 모달)"
            rows={2}
            value={(formState ?? form).memo ?? ''}
            onChange={e => handleFieldChange('memo', e.target.value)}
          />
        </div>

        {/* 상세 품목 리스트 (키워드 해당만 보기 옵션) */}
        <div className="bg-white border rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Item Details</h3>
            <div className="flex items-center gap-2 flex-wrap">
              {activeRules.keywords?.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowOnlyTargetItems((v) => !v)}
                  className={`text-[10px] font-bold px-2 py-1 rounded ${showOnlyTargetItems ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}
                  title={showOnlyTargetItems ? '전체 품목 보기' : '대상 품목만 보기'}
                >
                  {showOnlyTargetItems ? '대상만' : '전체'}
                </button>
              )}
              <button
                type="button"
                onClick={handleAddItem}
                className="text-[10px] font-bold px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-1"
              >
                <Plus size={12} /> 품목 추가
              </button>
            </div>
          </div>
          
          <div className="space-y-2">
            {(showOnlyTargetItems && activeRules.keywords?.length > 0
              ? ((formState ?? form).items ?? []).filter(it => isTarget(it))
              : ((formState ?? form).items ?? [])
            ).map((it, idx) => {
              const fullItems = (formState ?? form).items ?? [];
              const realIdx = fullItems.findIndex(i => i === it);
              if (realIdx < 0) return null;
              return (
              <div key={realIdx} className={`p-2 rounded-xl border-2 relative transition-all ${isTarget(it) ? 'bg-green-50 border-green-200' : 'bg-white border-slate-100'}`}>
                <div className="flex gap-2 mb-2 items-start">
                  <label className="flex flex-col items-center gap-0.5 shrink-0 cursor-pointer pt-0.5" title="캠페인 대상 품목 (인정 금액 합산)">
                    <input
                      type="checkbox"
                      checked={!!it.is_target || !!it.forceTarget}
                      onChange={(e) => handleItemChange(realIdx, 'is_target', e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600 cursor-pointer"
                    />
                    <span className="text-[9px] font-black text-slate-500 leading-none">대상</span>
                  </label>
                  <div className="flex-1 min-w-0 relative">
                    <input
                      className="w-full border border-slate-200 rounded-md px-2 py-1.5 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                      value={it.name ?? ''}
                      placeholder="상품명 (키워드 일치 시 대상 제안)"
                      onChange={(e) => handleItemChange(realIdx, 'name', e.target.value)}
                      onBlur={(e) => searchMaster(realIdx, e.target.value)}
                    />
                    {activeSearchIndex === realIdx && searchResults.length > 0 && (
                      <div className="absolute top-full left-0 w-full bg-white border shadow-2xl z-50 rounded-lg mt-1 overflow-hidden">
                        {searchResults.map((res) => (
                          <div key={res.id} onClick={() => applyMaster(res)} className="p-2 border-b last:border-0 hover:bg-blue-50 cursor-pointer text-[11px]">
                            <span className="font-bold">{res.name}</span> | <span className="text-slate-400">{res.barcode}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(realIdx)}
                    className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-100"
                    title="이 품목 삭제"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 pl-0 sm:pl-10 items-center">
                  <div className="flex items-center gap-1">
                    <span className="text-[9px] font-bold text-slate-400">단가</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="w-24 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono text-right outline-none focus:ring-2 focus:ring-blue-500"
                      value={it.price === 0 && !it.name ? '' : String(it.price ?? 0)}
                      onChange={(e) => handleItemChange(realIdx, 'price', e.target.value)}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[9px] font-bold text-slate-400">수량</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="w-14 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono text-right outline-none focus:ring-2 focus:ring-blue-500"
                      value={String(it.qty ?? 1)}
                      onChange={(e) => handleItemChange(realIdx, 'qty', e.target.value)}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[9px] font-bold text-slate-400">합계</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="w-28 border border-slate-200 rounded-md px-2 py-1 text-xs font-black text-right text-blue-700 outline-none focus:ring-2 focus:ring-blue-500"
                      value={it.total != null ? String(it.total) : ''}
                      onChange={(e) => handleItemChange(realIdx, 'total', e.target.value)}
                    />
                  </div>
                </div>
                <div className="mt-2 pl-0 sm:pl-10">
                  <input
                    className="w-full text-[10px] font-mono border border-dashed border-slate-200 rounded-md px-2 py-1 text-slate-500 outline-none focus:border-blue-300"
                    value={it.barcode || ''}
                    placeholder="바코드 (선택)"
                    onChange={(e) => handleItemChange(realIdx, 'barcode', e.target.value)}
                  />
                </div>
              </div>
            ); })}
          </div>
        </div>
      </div>

      {/* 하단 액션 버튼 그룹 — flex 열에서 스크롤 영역과 분리되어 하단 고정 */}
      <div className="z-20 grid shrink-0 grid-cols-3 gap-2 border-t border-slate-200 bg-white p-4 shadow-[0_-10px_30px_rgba(0,0,0,0.03)]">
        <button type="button" onClick={() => handleAction('SAVE')} className="bg-slate-100 text-slate-600 py-3 rounded-xl font-bold text-xs hover:bg-slate-200 transition-all flex flex-col items-center gap-0.5">
          <Save size={16}/> 임시 저장
        </button>
        <button
          type="button"
          onClick={() => handleAction('REJECT')}
          disabled={rejectSubmitting}
          className="bg-red-50 text-red-600 py-3 rounded-xl font-bold text-xs hover:bg-red-100 transition-all flex flex-col items-center gap-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <XCircle size={16}/> 검증 반려
          <span className="text-[10px] font-normal text-red-400/80">R</span>
        </button>
        <button
          type="button"
          onClick={() => handleAction('APPROVE')}
          disabled={typeof onApprove !== 'function' && !(formState ?? form).approval_no}
          className={`py-3 rounded-xl font-bold text-xs flex flex-col items-center gap-0.5 shadow-lg transition-all ${(typeof onApprove === 'function' || (formState ?? form).approval_no) ? 'bg-blue-600 text-white hover:bg-blue-700 active:scale-95' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}`}
        >
          <CheckCircle size={16}/> 검수 완료
          <span className={`text-[10px] font-normal ${(typeof onApprove === 'function' || (formState ?? form).approval_no) ? 'text-blue-200' : 'text-slate-400'}`}>Space / A</span>
        </button>
      </div>
    </div>
  );
}