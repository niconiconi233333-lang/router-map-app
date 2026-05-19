import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { 
  Sun, Cloud, CloudRain, CloudLightning, Snowflake, CloudFog, 
  Wind, Navigation, Thermometer 
} from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Weather mapping utility
const getWeatherIcon = (node) => {
  if (node.weatherText) {
    const text = node.weatherText;
    if (text.includes('晴')) return { icon: <Sun size={20} color="#fbbf24" />, label: text };
    if (text.includes('云') || text.includes('阴')) return { icon: <Cloud size={20} color="#94a3b8" />, label: text };
    if (text.includes('雾') || text.includes('霾')) return { icon: <CloudFog size={20} color="#cbd5e1" />, label: text };
    if (text.includes('雷')) return { icon: <CloudLightning size={20} color="#f59e0b" />, label: text };
    if (text.includes('雪')) return { icon: <Snowflake size={20} color="#e2e8f0" />, label: text };
    if (text.includes('雨')) return { icon: <CloudRain size={20} color="#60a5fa" />, label: text };
    return { icon: <Thermometer size={20} color="#3b82f6" />, label: text };
  }

  // WMO Weather Codes fallback
  const code = node.weatherCode;
  if (code === 0) return { icon: <Sun size={20} color="#fbbf24" />, label: '晴朗' };
  if (code >= 1 && code <= 3) return { icon: <Cloud size={20} color="#94a3b8" />, label: '多云' };
  if (code === 45 || code === 48) return { icon: <CloudFog size={20} color="#cbd5e1" />, label: '雾' };
  if (code >= 51 && code <= 67) return { icon: <CloudRain size={20} color="#60a5fa" />, label: '雨' };
  if (code >= 71 && code <= 77) return { icon: <Snowflake size={20} color="#e2e8f0" />, label: '雪' };
  if (code >= 80 && code <= 82) return { icon: <CloudRain size={20} color="#3b82f6" />, label: '阵雨' };
  if (code >= 95) return { icon: <CloudLightning size={20} color="#f59e0b" />, label: '雷暴' };
  return { icon: <Thermometer size={20} color="#3b82f6" />, label: '常规' };
};

// Create prominent weather badge
const createWeatherIconBadge = (node) => {
  const { icon, label } = getWeatherIcon(node);
  const iconHtml = renderToStaticMarkup(icon);
  const isExtreme = node.weatherText ? 
    (node.weatherText.includes('雷') || node.weatherText.includes('暴') || node.weatherText.includes('大雪')) : 
    (node.weatherCode >= 95 || node.weatherCode >= 65);

  return L.divIcon({
    className: `custom-weather-badge ${isExtreme ? 'extreme-pulse' : ''}`,
    html: `
      <div class="weather-badge-content">
        <div class="weather-icon-frame">${iconHtml}</div>
        <div class="weather-temp-info">
          <span class="temp-value">${Math.round(node.temperature)}°</span>
          <span class="weather-label">${label}</span>
        </div>
      </div>
    `,
    iconSize: [60, 40],
    iconAnchor: [30, 40],
  });
};

// Create prominent wind vector
const createWindIconVector = (direction, speed) => {
  const rotation = direction;
  // Color based on speed (km/h)
  let color = '#38bdf8'; // Normal
  if (speed > 25) color = '#f59e0b'; // Strong
  if (speed > 45) color = '#ef4444'; // Extreme

  return L.divIcon({
    className: 'wind-vector-container',
    html: `
      <div class="wind-vector-wrapper" style="transform: rotate(${rotation}deg); color: ${color};">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="19" x2="12" y2="5"></line>
          <polyline points="5 12 12 5 19 12"></polyline>
        </svg>
        <div class="wind-speed-pill" style="background: ${color}">${Math.round(speed)}</div>
      </div>
    `,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
};

const MapEvents = ({ onMapClick, step }) => {
  const map = useMapEvents({
    click(e) {
      if (step === 'SELECT_LOCATION') {
        onMapClick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  useEffect(() => {
    map.getContainer().style.cursor = step === 'SELECT_LOCATION' ? 'crosshair' : '';
  }, [step, map]);
  return null;
};

const MapBoundsUpdater = ({ routes, selectedRouteId }) => {
  const map = useMap();
  useEffect(() => {
    if (routes && routes.length > 0) {
      let activeRoute = routes.find(r => r.id === selectedRouteId) || routes[0];
      const bounds = L.latLngBounds(activeRoute.coordinates);
      map.flyToBounds(bounds, { padding: [50, 50], duration: 1.5 });
    }
  }, [routes, selectedRouteId, map]);
  return null;
};

const Map = ({ 
  step, 
  locations, 
  routes, 
  selectedRouteId, 
  setSelectedRouteId,
  weatherData, 
  onMapClick 
}) => {
  const defaultCenter = [25.0389, 102.7183]; // Kunming
  const zoom = 12;

  const handleRouteClick = (id) => {
    if (step === 'SELECT_ROUTE') setSelectedRouteId(id);
  };

  return (
    <MapContainer 
      center={defaultCenter} 
      zoom={zoom} 
      zoomControl={false}
      style={{ width: '100%', height: '100%' }}
    >
      <TileLayer
        url="http://webrd01.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}"
        attribution="&copy; 高德地图"
        className="dark-tiles"
      />

      <MapEvents onMapClick={onMapClick} step={step} />
      <MapBoundsUpdater routes={routes} selectedRouteId={selectedRouteId} />

      {/* Waypoint Markers */}
      {locations.map((loc, index) => {
        if (!loc || loc.lat === undefined) return null;
        let label = index === 0 ? '起点' : (index === locations.length - 1 ? '终点' : `途经点 ${index}`);
        return (
          <Marker key={`loc-${index}`} position={[loc.lat, loc.lon]}>
            <Popup>{label}: {loc.name || '已选位置'}</Popup>
          </Marker>
        );
      })}

      {/* Routes */}
      {routes && routes.map(route => {
        const isSelected = route.id === selectedRouteId;
        return (
          <Polyline 
            key={route.id}
            positions={route.coordinates} 
            pathOptions={{ 
              color: isSelected ? '#3b82f6' : '#64748b', 
              weight: isSelected ? 6 : 4, 
              opacity: isSelected ? 1 : 0.6 
            }}
            eventHandlers={{ click: () => handleRouteClick(route.id) }}
          />
        );
      })}

      {/* Weather Visualization */}
      {step === 'VIEW_WEATHER' && weatherData && weatherData.map((node, index) => {
        const isMajorNode = index === 0 || index === weatherData.length - 1 || index % 4 === 0;
        
        return (
          <React.Fragment key={`visual-${index}`}>
            {/* Wind Vector (Every Point) */}
            <Marker 
              position={[node.lat, node.lon]}
              icon={createWindIconVector(node.windDirection, node.windSpeed)}
              zIndexOffset={-100}
            >
              <Popup>
                <strong>风况明细</strong><br/>
                风速: {node.windSpeed} km/h<br/>
                风向: {node.windDirection}°
              </Popup>
            </Marker>

            {/* Weather Badge (Distributed Nodes) */}
            {isMajorNode && (
               <Marker 
                  position={[node.lat, node.lon]}
                  icon={createWeatherIconBadge(node)}
                  zIndexOffset={500}
                >
                  <Popup>
                    <div style={{ textAlign: 'center' }}>
                      <strong>预计气象</strong><br/>
                      温度: {node.temperature}°C<br/>
                      状态: {getWeatherIcon(node).label}<br/>
                      时间: {new Date(node.timeStr).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                    </div>
                  </Popup>
                </Marker>
            )}
          </React.Fragment>
        );
      })}
    </MapContainer>
  );
};

export default Map;
