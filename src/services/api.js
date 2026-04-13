import axios from 'axios';
import { gcj02ToWgs84, wgs84ToGcj02 } from '../utils/coordTransform';

/**
 * BACKEND API CALLS
 */
export const fetchSavedTrips = async () => {
  const response = await axios.get('/api/trips');
  return response.data;
};

export const saveTrip = async (name, locations, profile, route) => {
  const response = await axios.post('/api/trips', { name, locations, profile, route });
  return response.data;
};

export const deleteTrip = async (id) => {
  await axios.delete(`/api/trips/${id}`);
};

export const fetchAIAnalysis = async (profile, weatherData, locations) => {
  const response = await axios.post('/api/ai-analysis', { profile, weatherData, locations });
  return response.data;
};


/**
 * GEOCODING & ROUTING
 */
export const getCoordinates = async (locationName) => {
  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: { q: locationName, format: 'json', limit: 1 },
      timeout: 10000, 
    });

    if (response.data && response.data.length > 0) {
      const wgsLat = parseFloat(response.data[0].lat);
      const wgsLon = parseFloat(response.data[0].lon);
      const gcj = wgs84ToGcj02(wgsLat, wgsLon);
      return {
        lat: gcj[0],
        lon: gcj[1],
        name: response.data[0].display_name.split(',')[0]
      };
    }
    throw new Error(`Location not found: ${locationName}`);
  } catch (error) {
    throw new Error("Failed to find location. Map service might be restricted or slow.");
  }
};

export const getLocationName = async (lat, lon) => {
  try {
    const wgs = gcj02ToWgs84(lat, lon);
    const response = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: { lat: wgs[0], lon: wgs[1], format: 'json', accept_language: 'zh-CN' },
      timeout: 10000,
    });
    if (response.data && response.data.display_name) {
      const parts = response.data.display_name.split(',');
      return parts.length >= 2 ? `${parts[0]}, ${parts[1]}` : response.data.display_name;
    }
    return `位置 (${lat.toFixed(3)}, ${lon.toFixed(3)})`;
  } catch (error) {
    return `位置 (${lat.toFixed(3)}, ${lon.toFixed(3)})`;
  }
};

export const getRoutes = async (points, profile = 'bike') => {
  const filteredPoints = points.filter(p => p !== null && p.lat !== undefined);
  if (filteredPoints.length < 2) throw new Error("至少需要2个位置点才能规划路线");

  if (profile === 'driving') {
    return getRoutesOSRM(filteredPoints, 'driving');
  } else {
    return getRoutesBRouter(filteredPoints, profile);
  }
};

const getRoutesOSRM = async (points, profile) => {
  const coordsString = points.map(p => {
    const wgs = gcj02ToWgs84(p.lat, p.lon);
    return `${wgs[1]},${wgs[0]}`;
  }).join(';');

  const response = await axios.get(
    `https://router.project-osrm.org/route/v1/${profile}/${coordsString}`,
    { params: { overview: 'full', geometries: 'geojson' }, timeout: 15000 }
  );

  if (response.data.code === 'Ok') {
    return response.data.routes.map((r, index) => ({
      id: index,
      coordinates: r.geometry.coordinates.map(coord => wgs84ToGcj02(coord[1], coord[0])),
      duration: r.duration,
      distance: r.distance
    }));
  }
  throw new Error("路线计算失败");
};

const getRoutesBRouter = async (points, profile) => {
  const bProfile = profile === 'bike' ? 'trekking' : 'foot-passenger';
  const coordsString = points.map(p => {
    const wgs = gcj02ToWgs84(p.lat, p.lon);
    return `${wgs[1]},${wgs[0]}`;
  }).join('|');

  try {
    const response = await axios.get('https://brouter.de/brouter', {
      params: {
        lonlats: coordsString,
        profile: bProfile,
        alternativeidx: 0,
        format: 'geojson'
      },
      timeout: 20000
    });

    if (response.data && response.data.features && response.data.features.length > 0) {
      const feature = response.data.features[0];
      const coords = feature.geometry.coordinates.map(coord => wgs84ToGcj02(coord[1], coord[0]));
      const props = feature.properties;
      
      return [{
        id: 0,
        coordinates: coords,
        duration: parseInt(props['total-time']) || (parseInt(props['track-length']) / 5), 
        distance: parseInt(props['track-length']),
        isBRouter: true
      }];
    }
  } catch (e) {
    console.warn("BRouter failed, falling back to OSRM", e);
    return getRoutesOSRM(points, profile); 
  }
  throw new Error("未能计算出安全的骑行路线");
};

/**
 * HIGH-DENSITY SAMPLING MATH
 */
export const samplePointsDensity = (coordinates, maxIntervalMeters = 5000) => {
  if (!coordinates || coordinates.length < 2) return coordinates;
  
  const sampled = [coordinates[0]];
  let currentDistance = 0;
  
  for (let i = 1; i < coordinates.length; i++) {
    const p1 = coordinates[i - 1];
    const p2 = coordinates[i];
    
    // Haversine-ish approximate distance
    const dx = (p2[1] - p1[1]) * 111000 * Math.cos(p1[0] * Math.PI / 180);
    const dy = (p2[0] - p1[0]) * 111000;
    const d = Math.sqrt(dx * dx + dy * dy);
    
    currentDistance += d;
    
    if (currentDistance >= maxIntervalMeters) {
      sampled.push(p2);
      currentDistance = 0;
    }
  }
  
  if (sampled[sampled.length - 1] !== coordinates[coordinates.length - 1]) {
    sampled.push(coordinates[coordinates.length - 1]);
  }
  
  return sampled;
};

export const samplePoints = (coordinates, n) => {
  if (!coordinates || coordinates.length === 0) return [];
  if (coordinates.length <= n) return coordinates;
  const step = (coordinates.length - 1) / (n - 1);
  const points = [];
  for (let i = 0; i < n - 1; i++) {
    points.push(coordinates[Math.round(i * step)]);
  }
  points.push(coordinates[coordinates.length - 1]);
  return points;
};

export const getWeatherForPoints = async (gcjPoints, targetTimeISO) => {
  try {
    const wgsPoints = gcjPoints.map(p => gcj02ToWgs84(p[0], p[1]));
    const lats = wgsPoints.map(p => p[0]).join(',');
    const lons = wgsPoints.map(p => p[1]).join(',');

    const response = await axios.get('https://api.open-meteo.com/v1/forecast', {
      params: { latitude: lats, longitude: lons, hourly: 'temperature_2m,windspeed_10m,winddirection_10m,weather_code', timezone: 'auto' },
      timeout: 15000,
    });

    const targetTime = new Date(targetTimeISO);
    let isMulti = Array.isArray(response.data);
    let dataArray = isMulti ? response.data : [response.data];

    return dataArray.map((data, index) => {
      const hourly = data.hourly;
      let closestIndex = 0;
      let minDiff = Infinity;
      
      hourly.time.forEach((t, i) => {
        const diff = Math.abs(new Date(t) - targetTime);
        if (diff < minDiff) { closestIndex = i; minDiff = diff; }
      });

      return {
        lat: gcjPoints[index][0],
        lon: gcjPoints[index][1],
        temperature: hourly.temperature_2m[closestIndex],
        windSpeed: hourly.windspeed_10m[closestIndex],
        windDirection: hourly.winddirection_10m[closestIndex],
        weatherCode: hourly.weather_code[closestIndex],
        timeStr: hourly.time[closestIndex]
      };
    });
  } catch (error) {
    throw new Error("天气数据获取失败。");
  }
};
