import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Map from './components/Map';
import { 
  getRoutes, 
  samplePointsDensity, 
  getWeatherForPoints, 
  fetchSavedTrips, 
  saveTrip as apiSaveTrip, 
  deleteTrip as apiDeleteTrip,
  fetchAIAnalysis 
} from './services/api';

const calculateBearing = (start, end) => {
  if (!start || !end) return 0;
  const startLat = (start.lat * Math.PI) / 180;
  const startLon = (start.lon * Math.PI) / 180;
  const endLat = (end.lat * Math.PI) / 180;
  const endLon = (end.lon * Math.PI) / 180;
  
  const y = Math.sin(endLon - startLon) * Math.cos(endLat);
  const x = Math.cos(startLat) * Math.sin(endLat) -
            Math.sin(startLat) * Math.cos(endLat) * Math.cos(endLon - startLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return Math.round((brng + 360) % 360);
};

function App() {
  const [step, setStep] = useState('IDLE'); 
  const [editingIndex, setEditingIndex] = useState(null); 
  
  const [locations, setLocations] = useState([null, null]); 
  const [inputs, setInputs] = useState(['', '']);
  const [profile, setProfile] = useState('bike'); 
  
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [weatherData, setWeatherData] = useState(null);
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [aiError, setAiError] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  
  const [savedTrips, setSavedTrips] = useState([]);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Load saved trips from SQLite on mount
  useEffect(() => {
    loadSavedTrips();
  }, []);

  const loadSavedTrips = async () => {
    try {
      const trips = await fetchSavedTrips();
      setSavedTrips(trips);
    } catch (e) {
      console.error("Failed to load trips", e);
    }
  };

  const handleMapClick = (lat, lon) => {
    if (step === 'SELECT_LOCATION' && editingIndex !== null) {
      const newLocations = [...locations];
      newLocations[editingIndex] = { lat, lon, isPendingGeo: true };
      setLocations(newLocations);
      setStep('IDLE');
      setEditingIndex(null);
    }
  };

  const calculateRoutes = async (queryPoints) => {
    const isSafetyMode = profile === 'bike' || profile === 'foot';
    setLoadingMsg(isSafetyMode ? "正在为您计算最安全路径 (规避高架)..." : "正在为您寻找最优路径...");
    setErrorMsg("");
    try {
      const result = await getRoutes(queryPoints, profile);
      setRoutes(result);
      if (result.length > 0) setSelectedRouteId(result[0].id);
      setStep('SELECT_ROUTE');
    } catch (e) {
      setErrorMsg(e.message);
    } finally {
      setLoadingMsg("");
    }
  };

  const calculateWeather = async (targetTimeISO) => {
    const route = routes.find(r => r.id === selectedRouteId);
    if (!route) return;
    
    setLoadingMsg("正在获取沿途高密度气象数据...");
    setErrorMsg("");
    try {
      // High density sampling: every 5km (5000m)
      const visualNodes = samplePointsDensity(route.coordinates, 5000);
      const data = await getWeatherForPoints(visualNodes, targetTimeISO);
      setWeatherData(data);
      setStep('VIEW_WEATHER');

      // Trigger AI Analysis
      setIsAiLoading(true);
      setAiError("");
      try {
        // Prepare weather data with bearing context
        const dataWithContext = data.map((d, i) => {
          const nextNode = visualNodes[i + 1] || visualNodes[i];
          return {
            ...d,
            bearing: calculateBearing(visualNodes[i], nextNode)
          };
        });

        const aiResult = await fetchAIAnalysis(profile, dataWithContext, locations);
        setAiAnalysis(aiResult.analysis);
      } catch (aiErr) {
        console.error("AI Analysis failed:", aiErr);
        const errMsg = aiErr.response?.data?.error || aiErr.message;
        setAiError(errMsg);
      } finally {
        setIsAiLoading(false);
      }
    } catch (e) {
      setErrorMsg(e.message);
    } finally {
      setLoadingMsg("");
    }
  };

  const handleSaveTrip = async (name) => {
    try {
      setLoadingMsg("正在保存到数据库...");
      const validLocations = locations.filter(l => l !== null);
      const activeRoute = routes.find(r => r.id === selectedRouteId);
      await apiSaveTrip(name, validLocations, profile, activeRoute);
      await loadSavedTrips();
      setLoadingMsg("");
    } catch (e) {
      setErrorMsg("保存失败: " + e.message);
    }
  };

  const handleDeleteTrip = async (id) => {
    try {
      await apiDeleteTrip(id);
      await loadSavedTrips();
    } catch (e) {
      setErrorMsg("删除失败");
    }
  };

  const handleLoadTrip = async (trip) => {
    resetAll();
    setLocations(trip.locations);
    setInputs(trip.locations.map(l => l.name));
    setProfile(trip.profile);
    setAiAnalysis("");
    
    // If we have saved route geometry, skip the planning step and go directly to route selection
    if (trip.route) {
      setRoutes([trip.route]);
      setSelectedRouteId(trip.route.id);
      setStep('SELECT_ROUTE');
    }
  };

  const resetAll = () => {
    setLocations([null, null]);
    setInputs(['', '']);
    setRoutes([]);
    setSelectedRouteId(null);
    setWeatherData(null);
    setAiAnalysis("");
    setAiError("");
    setIsAiLoading(false);
    setStep('IDLE');
    setEditingIndex(null);
    setErrorMsg("");
  };

  return (
    <div className="app-container">
      <Sidebar 
        step={step}
        setStep={setStep}
        editingIndex={editingIndex}
        setEditingIndex={setEditingIndex}
        locations={locations}
        setLocations={setLocations}
        inputs={inputs}
        setInputs={setInputs}
        routes={routes}
        selectedRouteId={selectedRouteId}
        setSelectedRouteId={setSelectedRouteId}
        weatherData={weatherData}
        savedTrips={savedTrips}
        calculateRoutes={calculateRoutes}
        calculateWeather={calculateWeather}
        handleSaveTrip={handleSaveTrip}
        handleDeleteTrip={handleDeleteTrip}
        handleLoadTrip={handleLoadTrip}
        loadingMsg={loadingMsg}
        errorMsg={errorMsg}
        setErrorMsg={setErrorMsg}
        resetAll={resetAll}
        profile={profile}
        setProfile={setProfile}
        aiAnalysis={aiAnalysis}
        aiError={aiError}
        isAiLoading={isAiLoading}
      />
      
      <Map 
        step={step}
        locations={locations}
        routes={routes}
        selectedRouteId={selectedRouteId}
        setSelectedRouteId={setSelectedRouteId}
        weatherData={weatherData}
        onMapClick={handleMapClick}
      />
    </div>
  );
}

export default App;
