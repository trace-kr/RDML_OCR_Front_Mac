import React, { useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Database,
  FileSpreadsheet,
  Trash2,
  Settings,
  PlusCircle,
  AlertCircle,
  Globe,
  Folder,
  Hash,
  Info,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';

/** 캠페인별 엑셀 다운로드 컬럼 기본 정의 (campaign_rules EXCEL_FORMAT JSON과 동기) */
export const DEFAULT_EXCEL_FORMAT = [
  { key: 'id', visible: true, label: '접수번호', originalLabel: '접수번호' },
  { key: 'name', visible: true, label: '이름', originalLabel: '이름' },
  { key: 'phone', visible: true, label: '연락처', originalLabel: '연락처' },
  { key: 'store', visible: true, label: '상호명', originalLabel: '상호명' },
  { key: 'is_pass', visible: true, label: '승인상태', originalLabel: '승인상태' },
  { key: 'buy_date', visible: true, label: '결제일자', originalLabel: '결제일자' },
  { key: 'target_sum', visible: true, label: '대상금액', originalLabel: '대상금액' },
  { key: 'product_names', visible: true, label: '품목요약', originalLabel: '품목요약' },
  { key: 'pos_no', visible: true, label: '포스번호', originalLabel: '포스번호' },
  { key: 'memo', visible: true, label: '관리자메모', originalLabel: '관리자메모' },
  { key: 'sub_date', visible: true, label: '접수일자', originalLabel: '접수일자' },
  { key: 'address', visible: true, label: '주소', originalLabel: '주소' },
];

function cloneDefaultExcelFormat() {
  return DEFAULT_EXCEL_FORMAT.map((row) => ({ ...row }));
}

/** 기본 정의에 있는 key만 허용 (알 수 없는 컬럼 제거용) */
const DEFAULT_EXCEL_KEYS = new Set(DEFAULT_EXCEL_FORMAT.map((d) => d.key));
const DEF_BY_KEY = Object.fromEntries(DEFAULT_EXCEL_FORMAT.map((d) => [d.key, d]));

/**
 * 저장된 JSON과 기본 키 세트를 맞춤.
 * - 배열 순서는 저장된 parsed 순서를 유지 (위/아래 이동 반영).
 * - 기본에만 있는 키는 누락 시 맨 뒤에 기본값으로 보강.
 * - 기본에 없는 키는 무시.
 */
export function normalizeExcelFormatFromSaved(parsed) {
  if (!Array.isArray(parsed)) return cloneDefaultExcelFormat();
  const seen = new Set();
  const out = [];
  for (const x of parsed) {
    if (!x || typeof x.key !== 'string') continue;
    if (!DEFAULT_EXCEL_KEYS.has(x.key)) continue;
    const def = DEF_BY_KEY[x.key];
    seen.add(x.key);
    out.push({
      key: def.key,
      visible: typeof x.visible === 'boolean' ? x.visible : def.visible,
      label: typeof x.label === 'string' && x.label.trim() !== '' ? x.label : def.label,
      originalLabel: def.originalLabel,
    });
  }
  for (const def of DEFAULT_EXCEL_FORMAT) {
    if (!seen.has(def.key)) {
      out.push({ ...def });
    }
  }
  return out;
}

export default function MasterManagePage({ fetchCampaigns, refreshSummary }) {
  const [activeTab, setActiveTab] = useState('campaign'); 
  const [listData, setListData] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({});
  const [showCodeWarning, setShowCodeWarning] = useState(false);
  const uploadRef = useRef(null);
  
  // OCR 규칙 관리용 State
  const [selectedStore, setSelectedStore] = useState(null);
  const [storeRules, setStoreRules] = useState([]);
  const [newRule, setNewRule] = useState({ rule_type: 'VERTICAL_PARSE', description: '' });
  const [excelFormat, setExcelFormat] = useState(() => cloneDefaultExcelFormat());

  const moveExcelColumn = useCallback((index, delta) => {
    setExcelFormat((prev) => {
      const next = [...prev];
      const j = index + delta;
      if (j < 0 || j >= next.length) return prev;
      const t = next[index];
      next[index] = next[j];
      next[j] = t;
      return next;
    });
  }, []);

  const toggleExcelColumnVisible = useCallback((index) => {
    setExcelFormat((prev) =>
      prev.map((row, i) => (i === index ? { ...row, visible: !row.visible } : row))
    );
  }, []);

  const setExcelColumnLabel = useCallback((index, label) => {
    setExcelFormat((prev) => prev.map((row, i) => (i === index ? { ...row, label } : row)));
  }, []);

  const RULE_TYPES = [
    { value: 'keyword', label: '포함 키워드' },
    { value: 'min_price', label: '목표 금액' },
    { value: 'sms_number', label: '문자전송번호 (해당 단어 포함 시 무조건 승인)' },
  ];
  
  // [NEW] 수집 채널 옵션 정의
  const SOURCE_TYPES = [
      { value: 'manual', label: '📂 직접 업로드 (파일/이미지)' },
      { value: 'channel_o2o', label: '🌐 채널MO게시판(외부연동)' }
  ];

  // [핵심 자산] 검증된 '필승 공략법' 프리셋 - 100% 보존
  const OCR_RULE_TYPES = [
      { 
        value: 'VERTICAL_PARSE', 
        label: '🏗️ 세로형 영수증 모드 (독종: 할인/합계 강제 추출)',
        desc: `[VERTICAL PARSING STRATEGY]
                The OCR text is fragmented. Follow these STRICT execution steps:

                1. [Item Reconstruction]:
                - Find Index ('001', '002'). Text BETWEEN Index and Barcode is Name. (Remove 'P').
                - Barcode: 13-digits '880...'.
                - Price: Line immediately AFTER Barcode.
                - Qty: Next line.

                2. [Total Amount - MANDATORY]:
                - You MUST output the "total" field for every item.
                - Look for the line after Qty.
                - IF NOT FOUND, CALCULATE IT: Price * Qty = Total.
                - DO NOT OMIT THIS FIELD.

                3. [Discount - NEGATIVE ONLY]:
                - IGNORE lines like "1,000원할인". These are Labels, NOT amounts.
                - The Real Discount MUST come from a line starting with "-" (e.g., "-2,000").
                - If you see "-2,000", the discount is 2000.
                - If no negative number exists, discount is 0.

                4. [Approval Number]:
                - Find keyword "승인No" or "승인번호". Extract the number string.`
      },
      { 
        value: 'REMOVE_PREFIX_P', 
        label: '✂️ "P" 접두사 제거 (강력)',
        desc: `Line 1 always starts with an Index (001, 002..). IGNORE it. Then, if the text starts with 'P', REMOVE 'P'. (e.g., "005 P오뚜기..." -> Name is "오뚜기...")`
      },
      { 
        value: 'DISCOUNT_AT_SIGN', 
        label: '🏷️ "@" 할인 패턴 (다음 줄 금액)',
        desc: `Look for lines containing '@' (e.g., "1,000원할인@..."). The Discount Amount (negative number) might appear on the SAME line OR on the IMMEDIATE NEXT line. Look ahead to find the negative number.`
      },
      { 
        value: 'APPROVAL_NO', 
        label: '🔢 승인번호 추출',
        desc: `Look for the keyword "승인No" or "승인번호". Extract the number string immediately following it. (e.g., "승인No:00204226" -> "00204226")`
      },
      { 
        value: 'CUSTOM', 
        label: '✏️ 직접 입력 (사용자 정의)',
        desc: '' 
      },
      {
        value: 'TAIL_KEYWORD',
        label: '꼬리표 자동승인 키워드',
        desc: '응모권, 사은행사, 고객보관용',
      },
  ];

  useEffect(() => { loadData(activeTab); }, [activeTab]);

  const handlePresetChange = (e) => {
      const type = e.target.value;
      const preset = OCR_RULE_TYPES.find(t => t.value === type);
      setNewRule({ rule_type: type, description: preset ? preset.desc : '' });
  };

  const loadData = async (tabName) => {
      let url = '';
      const targetTab = tabName || activeTab;
      
      if (targetTab === 'campaign') url = '/api/v1/campaigns';
      else if (targetTab === 'store' || targetTab === 'rules') url = '/api/v1/master/search?type=store';
      else if (targetTab === 'product') url = '/api/v1/master/search?type=product';
      
      try { 
          const res = await axios.get(url); 
          if(res.data.success) setListData(res.data.data);
      } catch (e) { console.error(e); }
  };

  const loadRules = async (storeId) => {
      try {
          const res = await axios.get(`/api/v1/ocr/rules?store_id=${storeId}`);
          if (res.data.success) setStoreRules(res.data.data);
      } catch (e) { console.error(e); }
  };

  const handleNew = () => {
      setIsEditing(true);
      if (activeTab === 'campaign') {
          setFormData({ 
              id: null, 
              title: '', 
              code: '', 
              messageme_id: '',
              messageme_pw: '',
              startDate: '', 
              endDate: '', 
              source_type: 'manual', 
              rules: [{ type: 'keyword', name: '키워드', value: '' }] 
          });
          setExcelFormat(cloneDefaultExcelFormat());
      }
      else if (activeTab === 'store') setFormData({ name: '', biz_no: '', address: '' });
      else if (activeTab === 'product') setFormData({ name: '', barcode: '', price: '' });
  };

  const handleEdit = (item) => {
      if (activeTab === 'rules') {
          setSelectedStore(item);
          loadRules(item.id);
          const defaultPreset = OCR_RULE_TYPES[0];
          setNewRule({ rule_type: defaultPreset.value, description: defaultPreset.desc });
      } else {
          setIsEditing(true);
          if (activeTab === 'campaign') {
              const mapped = item.rules?.length
                ? item.rules.map((r) => ({
                    type: r.rule_type || 'keyword',
                    name: r.rule_name,
                    value: r.rule_value,
                  }))
                : [{ type: 'keyword', name: '키워드', value: '' }];
              const excelRule = mapped.find((r) => r.type === 'EXCEL_FORMAT');
              let nextExcel = cloneDefaultExcelFormat();
              if (excelRule?.value) {
                try {
                  nextExcel = normalizeExcelFormatFromSaved(JSON.parse(excelRule.value));
                } catch {
                  nextExcel = cloneDefaultExcelFormat();
                }
              }
              const rules = mapped.filter((r) => r.type !== 'EXCEL_FORMAT');
              if (!rules.length) rules.push({ type: 'keyword', name: '키워드', value: '' });
              setExcelFormat(nextExcel);
              setFormData({
                id: item.id,
                title: item.title,
                code: item.code || '',
                messageme_id: item.messageme_id || '',
                messageme_pw: item.messageme_pw || '',
                startDate: item.start_date,
                endDate: item.end_date,
                source_type: item.source_type || 'manual',
                rules,
              });
          } else { setFormData({ ...item }); }
      }
  };

  const handleSave = async () => {
      let url = '';
      if (activeTab === 'campaign') {
          if (!formData.code) return alert("캠페인 코드(폴더명)를 입력해주세요.");
          url = '/api/v1/campaigns';
      }
      else url = '/api/v1/master/save';

      let payload =
        activeTab === 'campaign'
          ? {
              ...formData,
              rules: [
                ...(formData.rules || []).filter((r) => r.type !== 'EXCEL_FORMAT'),
                {
                  type: 'EXCEL_FORMAT',
                  name: 'excel_format',
                  value: JSON.stringify(excelFormat),
                },
              ],
            }
          : { ...formData, type: activeTab };

      try { 
          const res = await axios.post(url, payload); 
          if (res.data.success) { 
              alert("저장되었습니다."); 
              setIsEditing(false); 
              loadData(activeTab); 
              // 헤더의 '진행 중인 캠페인' 드롭다운 즉시 갱신
              if (typeof refreshSummary === 'function') refreshSummary();
              else if (typeof fetchCampaigns === 'function') fetchCampaigns();
          } else { alert("오류: " + res.data.error); }
      } 
      catch (e) {
        const errorMsg = e.response?.data?.error || e.message || "알 수 없는 오류";
        alert("저장 실패: " + errorMsg);
        console.error("Save Error:", e);
      }
  };

  const handleAddRule = async () => {
      if (!newRule.description) return alert("규칙 내용을 입력하세요.");
      try {
          const res = await axios.post('/api/v1/ocr/rules', {
              store_id: selectedStore.id,
              rule_type: newRule.rule_type,
              description: newRule.description
          });
          if (res.data.success) {
              loadRules(selectedStore.id);
              alert("규칙이 추가되었습니다.");
          }
      } catch (e) { alert("규칙 추가 실패"); }
  };

  const handleDeleteRule = async (ruleId) => {
      if (!confirm("삭제하시겠습니까?")) return;
      try {
          const res = await axios.delete(`/api/v1/ocr/rules?id=${ruleId}`);
          if (res.data.success) loadRules(selectedStore.id);
      } catch (e) { alert("삭제 실패"); }
  };

  const handleUpload = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      const fd = new FormData(); 
      fd.append('file', file);
      fd.append('type', activeTab);
      const url = '/api/v1/master/upload';
      try { 
          const res = await axios.post(url, fd); 
          if (res.data.success) { alert(res.data.message); loadData(activeTab); } 
          else { alert(res.data.error); } 
      } catch (e) { alert("업로드 실패"); }
      e.target.value = '';
  };

  const addRule = () => setFormData(p => ({ ...p, rules: [...p.rules, { type: 'keyword', name: '', value: '' }] }));
  const removeRule = (i) => setFormData(p => ({ ...p, rules: p.rules.filter((_, idx) => idx !== i) }));
  const updateRule = (i, f, v) => {
    const r = [...formData.rules];
    r[i][f] = v;
    if (f === 'type' && v === 'sms_number' && !String(r[i].name || '').trim()) {
      r[i].name = '문자전송번호';
    }
    setFormData((p) => ({ ...p, rules: r }));
  };

  // [NEW] 캠페인 코드 입력 핸들러 (영문/숫자만 허용 + 한글 경고)
  const handleCodeChange = (e) => {
      const rawValue = e.target.value;
      // 한글 자음, 모음, 완성형 감지
      if (/[ㄱ-ㅎ|ㅏ-ㅣ|가-힣]/.test(rawValue)) {
          setShowCodeWarning(true);
          setTimeout(() => setShowCodeWarning(false), 2500);
      }
      const val = rawValue.replace(/[^A-Za-z0-9_]/g, '').toUpperCase();
      setFormData(prev => ({ ...prev, code: val }));
  };

  return (
    <div className="p-8 h-full flex flex-col">
      <p className="text-sm text-gray-500 mb-4">캠페인·매장·상품·OCR 규칙 관리</p>
      
      {/* 탭 메뉴 */}
      <div className="flex gap-2 border-b mb-6">
          {[{id:'campaign',label:'캠페인'}, {id:'store',label:'매장 관리'}, {id:'product',label:'상품 관리'}, {id:'rules',label:'OCR 규칙 관리'}].map(t => (
              <button key={t.id} onClick={()=>{setActiveTab(t.id); setIsEditing(false); setSelectedStore(null);}} 
                  className={`px-6 py-3 font-bold border-b-2 flex items-center gap-2 ${activeTab===t.id?'border-blue-600 text-blue-600':'border-transparent text-gray-500'}`}>
                  {t.id === 'rules' && <Settings size={16}/>}
                  {t.label}
              </button>
          ))}
      </div>

      <div className="flex-1 bg-white rounded shadow border flex overflow-hidden">
        {/* 좌측 리스트 */}
        <div className="w-1/3 border-r bg-gray-50 p-4 overflow-y-auto flex flex-col">
            <div className="flex gap-2 mb-4">
                {activeTab !== 'rules' && <button onClick={handleNew} className="flex-1 bg-blue-600 text-white py-2 rounded font-bold">+ 신규</button>}
                {(activeTab === 'store' || activeTab === 'product') && (
                    <><button onClick={()=>uploadRef.current.click()} className="flex-1 bg-green-600 text-white py-2 rounded font-bold flex justify-center items-center gap-1"><FileSpreadsheet size={16}/> 엑셀</button>
                    <input type="file" ref={uploadRef} onChange={handleUpload} accept=".csv" className="hidden"/></>
                )}
            </div>
            
            <div className="space-y-2">
                {listData.length === 0 && <div className="text-center text-gray-400 py-4">데이터가 없습니다.</div>}
                {listData.map((item, idx) => (
                    <div key={idx} onClick={() => handleEdit(item)} 
                        className={`p-4 bg-white border rounded cursor-pointer hover:shadow ${selectedStore?.id === item.id ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500' : ''}`}>
                        {activeTab === 'campaign' && (
                            <div>
                                <div className="font-bold flex justify-between items-start">
                                    <span>{item.title}</span>
                                    {item.source_type === 'channel_o2o' && <Globe size={16} className="text-indigo-600"/>}
                                </div>
                                <div className="text-xs text-blue-600 font-mono mt-1 mb-1 flex items-center gap-1">
                                    <Hash size={10}/> {item.code || `ID:${item.id}`}
                                </div>
                                <div className="text-xs text-gray-500">{item.start_date}~{item.end_date}</div>
                            </div>
                        )}
                        {(activeTab === 'store' || activeTab === 'rules') && <div><div className="font-bold">{item.name}</div><div className="text-xs text-gray-500">BIZ: {item.biz_no}</div></div>}
                        {activeTab === 'product' && <div><div className="font-bold">{item.name}</div><div className="text-xs text-gray-500">BAR: {item.barcode}</div></div>}
                    </div>
                ))}
            </div>
        </div>

        {/* 우측 상세 화면 */}
        <div className="flex-1 p-8 overflow-y-auto bg-white">
            {/* 1. OCR 규칙 관리 화면 */}
            {activeTab === 'rules' ? (
                selectedStore ? (
                    <div className="max-w-3xl mx-auto">
                        <h3 className="font-bold text-xl mb-1 flex items-center gap-2">{selectedStore.name} <span className="text-sm font-normal text-gray-500">({selectedStore.biz_no})</span></h3>
                        <p className="text-gray-400 text-sm mb-6 border-b pb-4">이 매장에 적용할 OCR 보정 규칙을 설정합니다.</p>
                        
                        <div className="space-y-3 mb-8">
                            {storeRules.map(rule => {
                                const preset = OCR_RULE_TYPES.find(t => t.value === rule.rule_type);
                                const label = preset ? preset.label : rule.rule_type;
                                return (
                                    <div key={rule.id} className="p-4 bg-gray-50 border rounded relative group">
                                        <div className="flex justify-between items-start mb-2">
                                            <span className="inline-block bg-blue-100 text-blue-800 text-[11px] px-2 py-0.5 rounded font-bold">
                                                {label}
                                            </span>
                                            <button onClick={()=>handleDeleteRule(rule.id)} className="text-gray-400 hover:text-red-500"><Trash2 size={16}/></button>
                                        </div>
                                        <div className="text-gray-700 text-xs font-mono bg-white p-2 rounded border whitespace-pre-wrap">
                                            {rule.description}
                                        </div>
                                    </div>
                                );
                            })}
                            {storeRules.length === 0 && <div className="text-center text-gray-400 py-8 border-2 border-dashed rounded bg-gray-50">
                                <AlertCircle className="mx-auto mb-2 opacity-50"/>
                                등록된 규칙이 없습니다.<br/>아래에서 규칙을 추가해주세요.
                            </div>}
                        </div>

                        <div className="bg-blue-50 p-5 rounded-lg border border-blue-100 shadow-sm">
                            <h4 className="font-bold text-blue-800 text-sm mb-3 flex items-center gap-2"><PlusCircle size={16}/> 새 규칙 추가</h4>
                            
                            <div className="mb-3">
                                <label className="block text-xs font-bold text-blue-900 mb-1">규칙 유형 (프리셋)</label>
                                <select className="w-full border p-2 rounded text-sm bg-white" value={newRule.rule_type} onChange={handlePresetChange}>
                                    {OCR_RULE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                                </select>
                            </div>

                            <div className="mb-3">
                                <label className="block text-xs font-bold text-blue-900 mb-1">상세 내용 (AI 지시사항)</label>
                                <textarea 
                                    className="w-full border p-3 rounded text-sm h-32 font-mono text-gray-700 focus:ring-2 focus:ring-blue-500 outline-none" 
                                    placeholder="AI에게 전달할 지시사항이 자동으로 입력됩니다." 
                                    value={newRule.description} 
                                    onChange={e=>setNewRule({...newRule, description:e.target.value})}
                                />
                                <p className="text-[10px] text-gray-500 mt-1 text-right">* 내용은 영어로 입력해야 AI 인식률이 가장 높습니다.</p>
                            </div>
                            
                            <button onClick={handleAddRule} className="w-full bg-blue-600 text-white py-3 rounded font-bold hover:bg-blue-700 transition shadow">
                                규칙 저장하기
                            </button>
                        </div>
                    </div>
                ) : <div className="flex flex-col items-center justify-center h-full text-gray-400">
                        <Settings size={48} className="mb-4 opacity-20"/>
                        <p>좌측 목록에서 매장을 선택하면 규칙 설정이 가능합니다.</p>
                    </div>
            ) : (
                /* 2. 기존 편집 화면 (캠페인, 매장, 상품) */
                isEditing ? 
                <div className="max-w-xl mx-auto">
                    <h3 className="font-bold mb-6 text-lg border-b pb-2">정보 입력</h3>
                    
                    {/* [수정] 캠페인 입력 폼 */}
                    {activeTab === 'campaign' && <>
                        <div className="mb-4">
                            <label className="block text-xs font-bold mb-1">명칭</label>
                            <input className="border w-full p-2 rounded" value={formData.title} onChange={e=>setFormData({...formData, title:e.target.value})}/>
                        </div>

                        <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 p-4 shadow-inner">
                            <label className="mb-1 flex items-center gap-1 text-xs font-bold text-blue-700">
                                <Folder size={12}/> 캠페인 코드 (폴더명)
                            </label>
                            <input
                                className="w-full rounded border bg-white p-2 font-mono font-bold text-blue-600 shadow-sm transition-all outline-none focus:ring-2 focus:ring-blue-500"
                                value={formData.code}
                                onChange={handleCodeChange}
                                placeholder="EX: SUMMER_EVENT_2025"
                            />
                            {showCodeWarning && (
                                <div className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-red-500 animate-pulse">
                                    <AlertCircle size={12} />
                                    한글은 지원하지 않습니다. 영문, 숫자, 언더바(_)만 입력해 주세요.
                                </div>
                            )}
                            <div className="mt-2 flex items-start gap-1.5 text-[11px] leading-tight text-blue-500">
                                <Info size={14} className="shrink-0 mt-0.5"/>
                                <span>이 코드가 PC의 <b>uploads</b> 폴더 하위 폴더명이 됩니다. 이미지는 해당 폴더에 수동으로 넣어주세요.</span>
                            </div>
                        </div>

                        <div className="flex gap-2 mb-4">
                            <div className="flex-1">
                                <label className="block text-xs font-bold mb-1">시작일</label>
                                <input type="date" className="border w-full p-2 rounded" value={formData.startDate} onChange={e=>setFormData({...formData, startDate:e.target.value})}/>
                            </div>
                            <div className="flex-1">
                                <label className="block text-xs font-bold mb-1">종료일</label>
                                <input type="date" className="border w-full p-2 rounded" value={formData.endDate} onChange={e=>setFormData({...formData, endDate:e.target.value})}/>
                            </div>
                        </div>

                        <div className="mb-6 rounded-lg border border-slate-200 bg-slate-50/80 p-4 shadow-inner">
                            <h4 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-800">
                                <FileSpreadsheet size={18} className="text-emerald-600" />
                                📊 엑셀 다운로드 양식 설정
                            </h4>
                            <p className="mb-3 text-[11px] leading-relaxed text-slate-500">
                                다운로드 시 컬럼 출력 여부·헤더 문구·순서를 캠페인별로 저장합니다. (DB: <code className="rounded bg-white px-1">campaign_rules</code> ·{' '}
                                <code className="rounded bg-white px-1">EXCEL_FORMAT</code>)
                            </p>
                            <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                                <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-100 text-[10px] font-black uppercase tracking-wide text-slate-600">
                                            <th className="w-10 px-2 py-2 text-center">출력</th>
                                            <th className="min-w-[100px] px-2 py-2">기본 컬럼명</th>
                                            <th className="min-w-[140px] px-2 py-2">엑셀 헤더명</th>
                                            <th className="w-[88px] px-2 py-2 text-center">순서</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {excelFormat.map((row, i) => (
                                            <tr key={row.key} className="border-b border-slate-100 last:border-0">
                                                <td className="px-2 py-2 text-center align-middle">
                                                    <input
                                                        type="checkbox"
                                                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                                        checked={row.visible}
                                                        onChange={() => toggleExcelColumnVisible(i)}
                                                        aria-label={`${row.originalLabel} 출력`}
                                                    />
                                                </td>
                                                <td className="px-2 py-2 align-middle">
                                                    <span className="font-mono text-[11px] font-bold text-slate-500">{row.key}</span>
                                                    <span className="ml-2 text-slate-400">({row.originalLabel})</span>
                                                </td>
                                                <td className="px-2 py-2 align-middle">
                                                    <input
                                                        className="w-full min-w-0 border border-slate-200 rounded px-2 py-1.5 text-xs font-medium outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-300"
                                                        value={row.label}
                                                        onChange={(e) => setExcelColumnLabel(i, e.target.value)}
                                                        placeholder={row.originalLabel}
                                                    />
                                                </td>
                                                <td className="px-1 py-2 align-middle">
                                                    <div className="flex justify-center gap-0.5">
                                                        <button
                                                            type="button"
                                                            title="위로"
                                                            disabled={i === 0}
                                                            onClick={() => moveExcelColumn(i, -1)}
                                                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"
                                                        >
                                                            <ChevronUp size={16} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="아래로"
                                                            disabled={i >= excelFormat.length - 1}
                                                            onClick={() => moveExcelColumn(i, 1)}
                                                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"
                                                        >
                                                            <ChevronDown size={16} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        
                        {/* 접수 채널 선택 드롭다운 */}
                        <div className="mb-6">
                            <label className="block text-xs font-bold mb-2 flex items-center gap-1"><Globe size={12}/> 접수 채널 (Data Source)</label>
                            <select 
                                className="border w-full p-2 rounded bg-white font-medium text-gray-700"
                                value={formData.source_type}
                                onChange={e => setFormData({ ...formData, source_type: e.target.value })}
                            >
                                {SOURCE_TYPES.map(t => (
                                    <option key={t.value} value={t.value}>{t.label}</option>
                                ))}
                            </select>

                            {formData.source_type === 'channel_o2o' && (
                                <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50 p-4 shadow-inner">
                                    <label className="mb-1 block text-xs font-bold text-indigo-700">
                                        메시지미 계정 ID
                                    </label>
                                    <input
                                        type="text"
                                        className="w-full rounded border p-2 font-mono font-bold text-indigo-700 shadow-sm transition-all bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                        placeholder="예: apm02"
                                        value={formData.messageme_id || ''}
                                        onChange={e => setFormData({ ...formData, messageme_id: e.target.value })}
                                    />
                                    <p className="mt-1.5 text-[11px] leading-tight text-indigo-500">
                                        * 해당 캠페인에 사용할 메시지미 사이트의 접속 ID를 입력하세요. (선택)
                                    </p>

                                    <label className="mt-3 mb-1 block text-xs font-bold text-indigo-700">
                                        메시지미 비밀번호
                                    </label>
                                    <input
                                        type="password"
                                        className="w-full rounded border p-2 font-mono font-bold text-indigo-700 shadow-sm transition-all bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                        placeholder="비밀번호 입력"
                                        value={formData.messageme_pw || ''}
                                        onChange={e => setFormData({ ...formData, messageme_pw: e.target.value })}
                                    />
                                    <p className="mt-1.5 text-[11px] leading-tight text-indigo-500">
                                        * 백엔드 자동 동기화(RPA) 로그인에 사용됩니다.
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="mb-4">
                            <label className="block text-xs font-bold mb-2">검수 규칙</label>
                            {formData.rules.map((r, i) => (
                                <div key={i} className="flex gap-2 mb-2">
                                    <select className="border p-2 w-1/3 rounded" value={r.type} onChange={e=>updateRule(i,'type',e.target.value)}>
                                        {RULE_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}
                                    </select>
                                    <input className="border p-2 flex-1 rounded" value={r.value} onChange={e=>updateRule(i,'value',e.target.value)} placeholder="값"/>
                                    <button onClick={()=>removeRule(i)} className="text-red-500 hover:text-red-700"><Trash2 size={16}/></button>
                                </div>
                            ))}
                            <button onClick={addRule} className="text-blue-600 text-sm font-bold hover:underline">+ 조건 추가</button>
                        </div>
                    </>}
                    
                    {activeTab === 'store' && <div className="space-y-4">
                        <div><label className="block text-xs font-bold mb-1">매장명</label><input className="border w-full p-3 rounded-lg" value={formData.name} onChange={e=>setFormData({...formData, name:e.target.value})}/></div>
                        <div><label className="block text-xs font-bold mb-1">사업자번호</label><input className="border w-full p-3 rounded-lg" value={formData.biz_no} onChange={e=>setFormData({...formData, biz_no:e.target.value})}/></div>
                        <div><label className="block text-xs font-bold mb-1">주소</label><input className="border w-full p-3 rounded-lg" value={formData.address || ''} onChange={e=>setFormData({...formData, address:e.target.value})}/></div>
                    </div>}

                    {activeTab === 'product' && <div className="space-y-4">
                        <div><label className="block text-xs font-bold mb-1">상품명</label><input className="border w-full p-3 rounded-lg" value={formData.name} onChange={e=>setFormData({...formData, name:e.target.value})}/></div>
                        <div><label className="block text-xs font-bold mb-1">바코드</label><input className="border w-full p-3 rounded-lg" value={formData.barcode} onChange={e=>setFormData({...formData, barcode:e.target.value})}/></div>
                        <div><label className="block text-xs font-bold mb-1">단가</label><input className="border w-full p-3 rounded-lg" type="number" value={formData.price || ''} onChange={e=>setFormData({...formData, price:e.target.value})}/></div>
                    </div>}

                    <div className="flex justify-end gap-2 mt-8 pt-4 border-t">
                        <button onClick={()=>setIsEditing(false)} className="px-6 py-2 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">취소</button>
                        <button onClick={handleSave} className="px-8 py-2 bg-blue-600 text-white rounded-lg font-bold shadow hover:bg-blue-700 active:scale-95 transition-all">저장하기</button>
                    </div>
                </div> 
                : <div className="text-center text-gray-400 mt-20 flex flex-col items-center gap-3">
                    <PlusCircle size={64} className="opacity-10"/>
                    <p className="font-medium text-lg">좌측 목록에서 항목을 선택하거나<br/>'신규' 버튼을 눌러 정보를 입력하세요.</p>
                  </div>
            )}
        </div>
      </div>
    </div>
  );
}