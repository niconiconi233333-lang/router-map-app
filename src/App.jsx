import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Map from './components/Map';
import { 
  getRoutes, 
  samplePointsDensity, 
  getWeatherForPoints, 
  fetchSavedTrips, 
  saveTrip as apiSaveTrip, 
  deleteTrip as apiDeleteTrip 
} from './services/api';

function App() {
  const [step, setStep] = useState('IDLE'); 
  const [editingIndex, setEditingIndex] = useState(null); 
  
  const [locations, setLocations] = useState([null, null]); 
  const [inputs, setInputs] = useState(['', '']);
  const [profile, setProfile] = useState('bike'); 
  
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [weatherData, setWeatherData] = useState(null);
  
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
