import React, { useState, useEffect } from 'react';
import { MapPin, Navigation, Clock, Loader2, Wind, Thermometer, AlertCircle, Map as MapIcon, Route, Plus, X, Bike, Car, Footprints, Save, Trash2, History, Sparkles } from 'lucide-react';
import { getLocationName, getCoordinates } from '../services/api';

const Sidebar = ({ 
  step, 
  setStep, 
  editingIndex,
  setEditingIndex,
  locations, 
  setLocations,
  inputs,
  setInputs,
  routes,
  selectedRouteId,
  setSelectedRouteId,
  weatherData,
  savedTrips,
  calculateRoutes,
  calculateWeather,
  handleSaveTrip,
  handleDeleteTrip,
  handleLoadTrip,
  loadingMsg,
  errorMsg,
  setErrorMsg,
  resetAll,
  profile,
  setProfile,
  aiAnalysis,
  aiError,
  isAiLoading
}) => {
  
  const [time, setTime] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 1);
    const tzOffset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
  });

  const [isSaving, setIsSaving] = useState(false);
  const [tripName, setTripName] = useState("");

  // Reverse Geocode Logic
  useEffect(() => {
    const resolveGeo = async () => {
      let changed = false;
      const newLocs = [...locations];
      const newInputs = [...inputs];

      for (let i = 0; i < newLocs.length; i++) {
        if (newLocs[i] && newLocs[i].isPendingGeo) {
          try {
            const name = await getLocationName(newLocs[i].lat, newLocs[i].lon);
            newLocs[i] = { ...newLocs[i], name, isPendingGeo: false };
            newInputs[i] = name;
            changed = true;
          } catch (e) { console.error(e); }
        }
      }
      if (changed) { setLocations(newLocs); setInputs(newInputs); }
    };
    resolveGeo();
  }, [locations, inputs, setLocations, setInputs]);

  const handleInputChange = (index, value) => {
    const newInputs = [...inputs];
    newInputs[index] = value;
    setInputs(newInputs);
  };

  const handleAddWaypoint = () => {
    const newLocs = [...locations];
    const newInputs = [...inputs];
    // Insert just before the end
    newLocs.splice(newLocs.length - 1, 0, null);
    newInputs.splice(newInputs.length - 1, 0, '');
    setLocations(newLocs);
    setInputs(newInputs);
  };

  const handleRemoveWaypoint = (index) => {
    if (inputs.length <= 2) return;
    const newLocs = [...locations];
    const newInputs = [...inputs];
    newLocs.splice(index, 1);
    newInputs.splice(index, 1);
    setLocations(newLocs);
    setInputs(newInputs);
  };

  const handleQueryRoutes = async (e) => {
    e.preventDefault();
    const finalLocs = [...locations];
    setErrorMsg("");
    try {
      for (let i = 0; i < inputs.length; i++) {
        if (!inputs[i].trim()) throw new Error(`请填写节点 ${i + 1}`);
        if (!finalLocs[i] || inputs[i] !== finalLocs[i].name) {
          finalLocs[i] = await getCoordinates(inputs[i]);
        }
      }
      setLocations(finalLocs);
      await calculateRoutes(finalLocs);
    } catch (err) { setErrorMsg(err.message); }
  };

  const onSaveClick = () => {
    if (step === 'IDLE' || step === 'SELECT_LOCATION') return;
    const defaultName = `${inputs[0]} 到 ${inputs[inputs.length-1]}`;
    setTripName(defaultName);
    setIsSaving(true);
  };

  const confirmSave = async () => {
    if (!tripName.trim()) return;
    await handleSaveTrip(tripName);
    setIsSaving(false);
  };

  return (
    <div className="sidebar">
      <div>
        <h1><Navigation size={24} color="#3b82f6" /> 旅程天气探索</h1>
        <p className="subtitle">在地图上交互点选，支持 SQLite 跨浏览器保存</p>
      </div>

      {(step === 'IDLE' || step === 'SELECT_LOCATION') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <form onSubmit={handleQueryRoutes} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
             <div className="form-group">
                <label>出行方式</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {['bike', 'driving', 'foot'].map(p => (
                    <button key={p} type="button" className={`btn-icon ${profile === p ? 'active' : ''}`} style={{ flex: 1, width: 'auto', gap: '4px' }} onClick={() => setProfile(p)}>
                      {p === 'bike' ? <Bike size={18}/> : p === 'driving' ? <Car size={18}/> : <Footprints size={18}/>}
                      {p === 'bike' ? '骑行' : p === 'driving' ? '驾车' : '步行'}
                    </button>
                  ))}
                </div>
              </div>

            {inputs.map((inputVal, i) => {
              const isActive = step === 'SELECT_LOCATION' && editingIndex === i;
              const isStart = i === 0;
              const isEnd = i === inputs.length - 1;
              return (
                <div className="form-group" key={i}>
                  <label>{isStart ? '起点' : (isEnd ? '终点' : `途经点 ${i}`)}</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <div className="input-wrapper" style={{ flex: 1 }}>
                      <MapPin size={18} color={isStart ? '#3b82f6' : (isEnd ? '#ef4444' : '#eab308')} />
                      <input 
                        type="text" 
                        placeholder={isActive ? "请在地图上点击..." : "输入位置"} 
                        value={inputVal}
                        onChange={e => handleInputChange(i, e.target.value)}
                      />
                    </div>
                    <button type="button" className={`btn-icon ${isActive ? 'active' : ''}`} onClick={() => {
                        if (isActive) { setStep('IDLE'); setEditingIndex(null); }
                        else { setEditingIndex(i); setStep('SELECT_LOCATION'); }
                    }}>
                      <MapIcon size={20} />
                    </button>
                    {!isStart && !isEnd && (
                      <button type="button" className="btn-icon" onClick={() => handleRemoveWaypoint(i)}>
                        <X size={20} color="#94a3b8" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {inputs.length < 5 && (
              <button type="button" className="btn-secondary" onClick={handleAddWaypoint} style={{ borderStyle: 'dashed' }}>
                <Plus size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} /> 添加途经点
              </button>
            )}
            
            <button type="submit" className="btn-primary" disabled={!!loadingMsg || step === 'SELECT_LOCATION'}>
              开始规划路线
            </button>
          </form>

          {/* History Section */}
          <div className="history-section">
            <h2><History size={16} /> 我的行程 (SQLite)</h2>
            <div className="history-list">
              {savedTrips.length === 0 && <p style={{fontSize: '12px', color: '#64748b'}}>暂无保存记录</p>}
              {savedTrips.map(trip => (
                <div key={trip.id} className="history-item" onClick={() => handleLoadTrip(trip)}>
                  <div className="history-item-info">
                    <h4>{trip.name}</h4>
                    <p>{trip.profile === 'bike' ? '骑行' : '驾车'} · {new Date(trip.created_at).toLocaleDateString()}</p>
                  </div>
                  <button className="delete-btn" onClick={(e) => { e.stopPropagation(); handleDeleteTrip(trip.id); }}>
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 'SELECT_ROUTE' && routes.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h4>找到 {routes.length} 条路线</h4>
          <div className="route-list">
            {routes.map((route, i) => (
              <div key={route.id} className={`route-card ${selectedRouteId === route.id ? 'selected' : ''}`} onClick={() => setSelectedRouteId(route.id)}>
                <div><Route size={16} /> 方案 {i + 1}</div>
                <small>{(route.distance / 1000).toFixed(1)} km | {Math.round(route.duration / 60)} min</small>
              </div>
            ))}
          </div>
          <div className="form-group">
            <label>出发时间</label>
            <div className="input-wrapper"> <Clock size={18} /> <input type="datetime-local" value={time} onChange={e => setTime(e.target.value)} /> </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={resetAll} className="btn-secondary" style={{ flex: 1 }}>重新选点</button>
            <button onClick={() => calculateWeather(new Date(time).toISOString())} className="btn-primary" style={{ flex: 2, marginTop: 0 }}>查询分段天气</button>
          </div>
          <button onClick={onSaveClick} className="btn-secondary" style={{ borderStyle: 'dashed', marginTop: '4px' }}>
             <Save size={16} style={{marginRight: '6px'}} /> 保存此行程到数据库
          </button>
        </div>
      )}

      {step === 'VIEW_WEATHER' && weatherData && (
        <div className="weather-results" style={{maxHeight: '400px', overflowY: 'auto'}}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <h3 style={{ fontSize: '14px', color: 'var(--text-muted)' }}>分段气象观测</h3>
            <button onClick={onSaveClick} className="btn-icon" title="保存行程"><Save size={18} /></button>
          </div>
          <div className="weather-summary" style={{fontSize: '12px', color: '#94a3b8', marginBottom: '12px'}}>
             地图上已绘制高密度风向矢量箭头与气象标签
          </div>

          {/* AI Travel Advice Section */}
          {(isAiLoading || aiAnalysis || aiError) && (
            <div className={`ai-advice-card ${isAiLoading ? 'loading' : ''} ${aiError ? 'error' : ''}`}>
              <div className="ai-advice-header">
                <Sparkles size={16} className="sparkle-icon" />
                <span>Kimi 暖心行程建议</span>
              </div>
              <div className="ai-advice-body">
                {isAiLoading ? (
                  <div className="ai-loading-text">
                    <Loader2 size={14} className="animate-spin" />
                    AI 正在为您分析路况与气象...
                  </div>
                ) : aiError ? (
                  <div style={{ color: '#f87171', fontSize: '12px' }}>
                    <AlertCircle size={14} style={{ display: 'inline', marginRight: '4px' }} />
                    {aiError}
                  </div>
                ) : (
                  <p>{aiAnalysis}</p>
                )}
              </div>
            </div>
          )}

          {weatherData.filter((_, i) => i % 4 === 0 || i === weatherData.length - 1).map((node, i) => (
            <div key={i} className="weather-point">
              <div className="weather-info">
                <h3>采样点 {i + 1}</h3>
                <p><Thermometer size={14} color="#3b82f6" /> {node.temperature}°C </p>
                <p><Wind size={14} color="#94a3b8" /> {node.windSpeed} km/h (风向 {node.windDirection}°)</p>
              </div>
            </div>
          ))}
          <button onClick={resetAll} className="btn-primary" style={{ marginTop: '12px' }}>规划新之旅</button>
        </div>
      )}

      {isSaving && (
        <div className="modal-overlay" style={{position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          <div className="glass-panel" style={{padding: '24px', width: '300px', textAlign: 'center'}}>
            <h3>命名您的行程</h3>
            <input 
              type="text" 
              className="btn-secondary" 
              style={{width: '100%', background: 'rgba(255,255,255,0.1)', color: 'white', marginTop: '12px', textAlign: 'left', padding: '10px'}} 
              value={tripName} 
              onChange={e => setTripName(e.target.value)} 
            />
            <div style={{display: 'flex', gap: '8px', marginTop: '20px'}}>
              <button onClick={() => setIsSaving(false)} className="btn-secondary" style={{flex: 1}}>取消</button>
              <button onClick={confirmSave} className="btn-primary" style={{flex: 1, marginTop: 0}}>确认保存</button>
            </div>
          </div>
        </div>
      )}

      {loadingMsg && <div style={{ color: '#3b82f6', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', marginTop: '12px'}}> <Loader2 className="loading-spinner" size={16} /> {loadingMsg} </div>}
      {errorMsg && <div className="error-message" style={{marginTop: '12px'}}> <AlertCircle size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }}/> {errorMsg} </div>}
    </div>
  );
};

export default Sidebar;
