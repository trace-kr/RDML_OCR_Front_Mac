import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  RefreshCw, Store, ShoppingCart, Save, PlusCircle, Trash2, AlertCircle, Lock 
} from 'lucide-react';

export default function TabMasterData({ campaigns, selectedCampaignId, onRefreshCampaigns }) {
  const [viewType, setViewType] = useState('PRODUCT');
  const [masterList, setMasterList] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [formData, setFormData] = useState({
    title: '', startDate: '', endDate: '', targetAmount: '', keywords: ''
  });

  useEffect(() => {
    if (selectedCampaignId && campaigns.length > 0) {
      const camp = campaigns.find(c => c.id === parseInt(selectedCampaignId));
      if (camp) {
        // min_price 대응
        const amtRule = camp.rules?.find(r => r.rule_type === 'target_amount' || r.rule_type === 'min_price');
        const kwRules = camp.rules?.filter(r => r.rule_type === 'keyword').map(r => r.rule_value);
        setFormData({
            title: camp.title || '',
            startDate: camp.start_date || '',
            endDate: camp.end_date || '',
            targetAmount: amtRule ? amtRule.rule_value : '',
            keywords: kwRules ? kwRules.join(', ') : ''
        });
      }
    } else { resetForm(); }
  }, [selectedCampaignId, campaigns]);

  useEffect(() => { fetchMasterData(); }, [viewType, searchQuery]);

  const fetchMasterData = async () => {
    try {
        const type = viewType === 'PRODUCT' ? 'product' : 'store';
        const res = await axios.get(`/api/v1/master/search?q=${searchQuery}&type=${type}`);
        if(res.data.success) setMasterList(res.data.data);
    } catch (e) { console.error(e); }
  };

  const resetForm = () => {
      setFormData({ title: '', startDate: '', endDate: '', targetAmount: '', keywords: '' });
  };

  const handleSave = async () => {
      if (!formData.title) return alert("캠페인 명을 입력하세요.");
      // 생성 시에는 규칙 저장, 수정 시에는 규칙 유지 (Read-Only)
      const rules = [];
      if (!selectedCampaignId) {
          if (formData.targetAmount) rules.push({ type: 'min_price', name: '목표금액', value: formData.targetAmount.replace(/,/g, '') });
          if (formData.keywords) {
              formData.keywords.split(',').map(k => k.trim()).filter(k => k).forEach(k => {
                  rules.push({ type: 'keyword', name: '필수키워드', value: k });
              });
          }
      }

      const payload = {
          id: selectedCampaignId || null,
          title: formData.title,
          startDate: formData.startDate,
          endDate: formData.endDate,
          rules: rules
      };

      try {
          await axios.post('/api/v1/campaigns', payload);
          alert(selectedCampaignId ? "기본 정보가 수정되었습니다." : "신규 캠페인이 등록되었습니다.");
          if (onRefreshCampaigns) onRefreshCampaigns();
          if (!selectedCampaignId) resetForm();
      } catch (e) { alert("저장 실패: " + e.message); }
  };

  const handleDelete = async () => {
      if (!selectedCampaignId) return;
      if (!confirm("정말 삭제하시겠습니까?")) return;
      try {
          await axios.delete(`/api/v1/campaigns/${selectedCampaignId}`);
          alert("삭제되었습니다.");
          if (onRefreshCampaigns) onRefreshCampaigns();
          resetForm();
      } catch (e) { alert("삭제 실패: " + e.message); }
  };

  return (
    <div className="flex h-full bg-gray-100 p-6 gap-6">
      {/* 좌측 폼 */}
      <div className="w-1/3 bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-col h-full overflow-y-auto">
         <div className="flex justify-between items-center border-b pb-4 mb-4">
            <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                {selectedCampaignId ? "🛠️ 캠페인 정보 (수정)" : "✨ 신규 캠페인 등록"}
            </h2>
            {selectedCampaignId && (
                <button onClick={resetForm} className="text-xs bg-gray-100 px-2 py-1 rounded text-gray-500 hover:bg-gray-200 flex items-center gap-1">
                    <PlusCircle size={12}/> 신규 모드
                </button>
            )}
         </div>

         <div className="space-y-4 flex-1">
            <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">캠페인 명칭</label>
                <input className="w-full border p-2 rounded" value={formData.title} onChange={e=>setFormData({...formData, title:e.target.value})} />
            </div>
            <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-xs font-bold text-gray-500 mb-1">시작일</label><input type="date" className="w-full border p-2 rounded text-sm" value={formData.startDate} onChange={e=>setFormData({...formData, startDate:e.target.value})}/></div>
                <div><label className="block text-xs font-bold text-gray-500 mb-1">종료일</label><input type="date" className="w-full border p-2 rounded text-sm" value={formData.endDate} onChange={e=>setFormData({...formData, endDate:e.target.value})}/></div>
            </div>

            {/* 규칙 (Read-Only) */}
            <div className={`p-4 rounded-lg border ${selectedCampaignId ? 'bg-gray-50 border-gray-200' : 'bg-blue-50 border-blue-100'}`}>
                <div className="flex items-center gap-2 mb-3 text-sm font-bold">
                    <AlertCircle size={16} className={selectedCampaignId ? "text-gray-500" : "text-blue-800"}/>
                    <span className={selectedCampaignId ? "text-gray-600" : "text-blue-800"}>{selectedCampaignId ? "검증 규칙 (수정 불가)" : "검증 규칙 설정"}</span>
                    {selectedCampaignId && <Lock size={12} className="text-gray-400"/>}
                </div>
                
                <div className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-gray-500 mb-1">목표 인정 금액</label>
                        {selectedCampaignId ? (
                            <div className="font-mono text-lg font-bold text-gray-700">{Number(formData.targetAmount).toLocaleString()} <span className="text-sm text-gray-400">원</span></div>
                        ) : (
                            <input type="number" className="w-full border p-2 rounded bg-white" value={formData.targetAmount} onChange={e=>setFormData({...formData, targetAmount:e.target.value})} placeholder="30000"/>
                        )}
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-gray-500 mb-1">포함 키워드</label>
                        {selectedCampaignId ? (
                            <div className="flex flex-wrap gap-1">
                                {formData.keywords ? formData.keywords.split(',').map((k, i) => (
                                    <span key={i} className="bg-white border border-gray-300 text-gray-600 px-2 py-1 rounded text-xs font-bold">{k.trim()}</span>
                                )) : <span className="text-gray-400 text-xs">키워드 없음</span>}
                            </div>
                        ) : (
                            <textarea className="w-full border p-2 rounded text-sm h-20 bg-white" value={formData.keywords} onChange={e=>setFormData({...formData, keywords:e.target.value})} placeholder="키워드 입력"/>
                        )}
                    </div>
                </div>
            </div>
         </div>

         <div className="mt-6 pt-4 border-t flex gap-2">
            {selectedCampaignId && <button onClick={handleDelete} className="bg-red-100 text-red-600 px-4 py-3 rounded-lg font-bold hover:bg-red-200"><Trash2 size={20}/></button>}
            <button onClick={handleSave} className="flex-1 bg-blue-600 text-white py-3 rounded-lg font-bold hover:bg-blue-700 flex justify-center items-center gap-2"><Save size={18}/>{selectedCampaignId ? "기본 정보 수정" : "캠페인 등록"}</button>
         </div>
      </div>

      {/* 우측 목록 (동일) */}
      <div className="w-2/3 bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-col">
         <div className="flex justify-between items-center border-b border-gray-100 pb-4 mb-4">
            <h2 className="text-lg font-bold text-gray-800">기준정보 DB 현황</h2>
            <div className="flex bg-gray-100 p-1 rounded-lg">
               <button onClick={()=>setViewType('PRODUCT')} className={`px-4 py-2 text-xs font-bold rounded-md ${viewType==='PRODUCT'?'bg-white shadow text-blue-600':'text-gray-500'}`}><ShoppingCart size={14} className="inline mr-1"/> 상품</button>
               <button onClick={()=>setViewType('STORE')} className={`px-4 py-2 text-xs font-bold rounded-md ${viewType==='STORE'?'bg-white shadow text-purple-600':'text-gray-500'}`}><Store size={14} className="inline mr-1"/> 매장</button>
            </div>
         </div>
         <div className="mb-4 relative">
            <input className="w-full border p-2.5 pl-10 rounded-lg bg-gray-50 text-sm" placeholder="검색..." value={searchQuery} onChange={(e)=>setSearchQuery(e.target.value)} />
            <RefreshCw className="absolute left-3.5 top-3 text-gray-400" size={16}/>
         </div>
         <div className="flex-1 overflow-y-auto border rounded-lg bg-gray-50">
            <table className="w-full text-sm text-left">
               <thead className="bg-white text-gray-500 font-bold sticky top-0 shadow-sm">
                  <tr>
                     {viewType === 'PRODUCT' ? (
                        <> <th className="p-3 border-b">바코드</th> <th className="p-3 border-b">상품명</th> <th className="p-3 border-b text-right">단가</th> </>
                     ) : (
                        <> <th className="p-3 border-b">사업자번호</th> <th className="p-3 border-b">매장명</th> <th className="p-3 border-b">주소</th> </>
                     )}
                  </tr>
               </thead>
               <tbody className="bg-white divide-y divide-gray-100">
                  {masterList.map((item, idx) => (
                    <tr key={idx} className="hover:bg-blue-50">
                       {viewType === 'PRODUCT' ? (
                          <> <td className="p-3 font-mono">{item.barcode}</td> <td className="p-3">{item.name}</td> <td className="p-3 text-right">{item.price?.toLocaleString()}</td> </>
                       ) : (
                          <> <td className="p-3 font-mono">{item.biz_no}</td> <td className="p-3">{item.name}</td> <td className="p-3">{item.address}</td> </>
                       )}
                    </tr>
                  ))}
               </tbody>
            </table>
         </div>
      </div>
    </div>
  );
}