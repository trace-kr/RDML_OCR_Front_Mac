import React from 'react';
import { 
  X, AlertCircle, CheckCircle, XCircle, RotateCcw, 
  Image as ImageIcon, Info, Plus, Trash2, Hash
} from 'lucide-react';

export default function VerificationPanel({ 
  selectedResult, 
  onClose,
  formState,
  setFormState,
  onVerify,
  onApprove,
  onItemChange,
  isTargetItem,
  activeRules
}) {
  // 1. 선택된 데이터가 없으면 렌더링하지 않음
  if (!selectedResult) return null;

  // ---------------------------------------------------------------
  // [상태 판별 로직] 다양한 반려 키워드 대응 (보스 요청 사항 반영)
  // ---------------------------------------------------------------
  const statusValue = selectedResult.status || selectedResult.is_pass || '';
  const isRejected = [
    'REJECTED', 'REJECT', 'FAIL', '반려', '거절', '검증실패'
  ].includes(statusValue);

  // 반려 사유 필드 유연하게 매칭
  const rejectReasonText = 
    selectedResult.reject_reason || selectedResult.reason || 
    selectedResult.memo || selectedResult.message || 
    selectedResult.note || selectedResult.comment || selectedResult.description;

  // 품목 수동 추가 핸들러
  const handleAddItem = () => {
    const newItem = { name: '', price: 0, qty: 1, barcode: '', forceTarget: false };
    setFormState({ ...formState, items: [...formState.items, newItem] });
  };

  // 품목 삭제 핸들러
  const handleRemoveItem = (idx) => {
    const newItems = formState.items.filter((_, i) => i !== idx);
    setFormState({ ...formState, items: newItems });
  };

  return (
    <div className="h-full flex flex-col bg-white font-sans shadow-2xl">
      
      {/* 1. 패널 헤더 */}
      <div className="flex justify-between items-center px-6 py-4 border-b bg-white shrink-0">
        <div>
          <h2 className="font-bold text-lg text-gray-900 flex items-center gap-2">
            <CheckCircle className="text-blue-600" size={20} /> 상세 검증 패널
          </h2>
          <span className="text-[10px] text-gray-400 font-mono">UID: {selectedResult.id}</span>
        </div>
        <div className="flex items-center gap-2">
           {selectedResult.savedData && (
             <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-1 rounded font-bold border border-blue-200">기록 존재</span>
           )}
           <button 
             onClick={onClose} 
             className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full transition-colors"
           >
             <X size={20} />
           </button>
        </div>
      </div>

      {/* 2. 스크롤 가능한 본문 영역 */}
      <div className="flex-1 overflow-y-auto p-6 bg-gray-50 space-y-6">
        
        {/* [Alert] 이전 반려 정보 알림 창 */}
        {isRejected && (
          <div className="bg-white border border-red-200 rounded-xl shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-2">
            <div className="bg-red-50 px-4 py-2 border-b border-red-100 flex items-center gap-2">
              <AlertCircle className="text-red-600" size={16} />
              <span className="text-sm font-bold text-red-800">이전 검증 반려됨</span>
            </div>
            <div className="p-4">
              <div className="text-sm text-gray-700 bg-red-50/50 p-3 rounded-lg border border-red-100 mb-2">
                <span className="font-bold text-red-700 block mb-1">[반려 사유]</span> 
                {rejectReasonText || "기록된 사유 내용이 없습니다."}
              </div>
              <p className="text-[10px] text-red-500 italic leading-tight">
                * 데이터를 수정하여 재승인하거나, 사유를 변경하여 재반려 할 수 있습니다.
              </p>
            </div>
          </div>
        )}

        {/* [A] 기본 정보 섹션 */}
        <div className="bg-white border rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex justify-between items-center border-b pb-2">
            <h3 className="font-bold text-gray-800 text-sm flex items-center gap-2">기본 정보</h3>
            <button 
              onClick={onVerify}
              className="text-[10px] bg-indigo-50 text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-100 font-black flex items-center gap-1.5 transition-all active:scale-95 border border-indigo-100"
            >
              <RotateCcw size={12} /> OCR 실시간 분석
            </button>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 font-black uppercase">매장 정보</label>
              <input 
                className="border-gray-200 border w-full p-2 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold" 
                value={formState.store} 
                onChange={e => setFormState({...formState, store: e.target.value})}
                placeholder="매장명"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 font-black uppercase">구매 일시</label>
              <input 
                className="border-gray-200 border w-full p-2 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold" 
                value={formState.date} 
                onChange={e => setFormState({...formState, date: e.target.value})}
                placeholder="YYYY-MM-DD"
              />
            </div>
          </div>

          <div className="space-y-1 pt-2">
            <label className="text-[10px] text-gray-400 font-black uppercase flex items-center gap-1"><ImageIcon size={10}/> 고객 등록 주소</label>
            <div className="p-3 bg-gray-50 border border-gray-100 rounded-lg text-[11px] font-medium text-gray-600 leading-normal">
              {selectedResult.address || '등록된 주소 정보 없음'}
            </div>
          </div>
        </div>

        {/* [B] 금액 현황판 (캠페인 달성 여부 시각화) */}
        <div className="p-5 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-2xl shadow-lg relative overflow-hidden text-white">
          <div className="flex justify-between items-center mb-3 relative z-10">
            <label className="text-xs font-bold flex items-center gap-1.5 opacity-90">
              <Info size={14}/> 캠페인 인정 금액 (합계)
            </label>
            <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-bold backdrop-blur-md border border-white/20">
              목표: {activeRules.targetAmount.toLocaleString()}원
            </span>
          </div>
          <div className="text-3xl font-black text-right tracking-tight drop-shadow-md">
            {formState.targetSum.toLocaleString()}<span className="text-lg ml-1 opacity-70 font-normal">원</span>
          </div>
          <div className={`mt-3 py-1.5 px-3 rounded-lg text-[10px] font-bold text-center border ${
            formState.isPass 
              ? 'bg-green-500/20 border-green-400/30 text-green-300' 
              : 'bg-red-500/20 border-red-400/30 text-red-200'
          }`}>
            {formState.isPass ? "✓ 승인 조건 충족 (PASS)" : "✕ 금액 미달 (INSUFFICIENT)"}
          </div>
        </div>

        {/* [C] 구매 품목 리스트 (수정 및 강제 포함 로직) */}
        <div className="space-y-3">
          <div className="flex justify-between items-end px-1">
            <h3 className="font-bold text-gray-800 text-sm flex items-center gap-2">
              🛒 구매 품목 
              <span className="text-[10px] font-normal text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">수정 가능</span>
            </h3>
            <button 
              onClick={handleAddItem}
              className="text-[10px] text-blue-600 font-bold flex items-center gap-1 hover:underline"
            >
              <Plus size={12}/> 행 추가
            </button>
          </div>

          <div className="border rounded-xl overflow-hidden border-gray-200 shadow-sm bg-white">
            <div className="flex gap-1 bg-gray-50 p-2 text-[10px] font-black text-gray-400 border-b uppercase">
              <span className="w-8 text-center">인정</span>
              <span className="flex-1 px-1">상세 품목명</span>
              <span className="w-16 text-right px-1">금액</span>
              <span className="w-8"></span>
            </div>
            
            <div className="max-h-[280px] overflow-y-auto divide-y divide-gray-100 scrollbar-thin">
              {formState.items.map((item, i) => (
                <div key={i} className={`flex gap-1 p-2 items-center transition-colors ${isTargetItem(item) ? 'bg-green-50/70' : 'hover:bg-gray-50'}`}>
                  <div className="flex items-center justify-center w-8">
                    <input 
                      type="checkbox" 
                      checked={item.forceTarget || false} 
                      onChange={e => onItemChange(i, 'forceTarget', e.target.checked)} 
                      className="w-4 h-4 text-blue-600 rounded cursor-pointer accent-blue-600"
                      title="키워드 상관없이 금액 포함"
                    />
                  </div>
                  <input 
                    className="border-none bg-transparent p-1 text-xs flex-1 font-bold focus:ring-1 focus:ring-blue-100 rounded" 
                    value={item.name} 
                    onChange={e => onItemChange(i, 'name', e.target.value)}
                  />
                  <input 
                    className="border-none bg-transparent p-1 text-xs w-16 text-right font-mono font-black text-gray-700" 
                    value={item.price} 
                    onChange={e => onItemChange(i, 'price', e.target.value)}
                  />
                  <button 
                    onClick={() => handleRemoveItem(i)}
                    className="w-8 flex justify-center text-gray-300 hover:text-red-500 transition-colors"
                  >
                    <Trash2 size={12}/>
                  </button>
                </div>
              ))}
              
              {formState.items.length === 0 && (
                <div className="p-12 text-center text-gray-400 text-xs italic flex flex-col items-center gap-2">
                  <Hash size={24} className="opacity-10"/>
                  인식된 품목 데이터가 없습니다.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* [D] 메모 영역 */}
        <div className="space-y-1">
          <label className="text-[10px] text-gray-400 font-black uppercase">검수 메모 / 반려 사유</label>
          <textarea 
            className="border-gray-200 border w-full p-3 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-none transition-all h-24 resize-none font-medium bg-white shadow-sm" 
            placeholder="반려 시 사유를 반드시 적어주세요. 이 내용은 결과 데이터에 포함됩니다." 
            value={formState.memo} 
            onChange={e => setFormState({...formState, memo: e.target.value})}
          />
        </div>

      </div>

      {/* 3. 하단 액션 버튼 영역 (Floating Style) */}
      <div className="p-5 border-t bg-white flex gap-3 shadow-[0_-10px_15px_-3px_rgba(0,0,0,0.05)] shrink-0">
        <button 
          onClick={() => setFormState({...formState, isPass: false})}
          className="flex-1 py-4 bg-white border border-red-200 text-red-600 font-black rounded-2xl hover:bg-red-50 hover:border-red-300 transition-all flex justify-center items-center gap-2 text-sm shadow-sm active:scale-95"
        >
          <XCircle size={18} /> 반려
        </button>
        <button 
          onClick={onApprove}
          className="flex-[2.5] py-4 bg-blue-600 text-white font-black rounded-2xl hover:bg-blue-700 shadow-xl shadow-blue-500/30 transition-all flex justify-center items-center gap-3 text-base active:scale-95"
        >
          <CheckCircle size={20} /> 검수 완료 (저장)
        </button>
      </div>
    </div>
  );
}