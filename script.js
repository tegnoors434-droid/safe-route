const API = "/api";
const DEFAULT_WATER_THRESHOLD = 300; // Calibrate using actual dry/wet sensor readings.
let map, deviceMarker, destinationMarker, routeLayer;
let destination = null;
let lastRouteKey = "";
let latestDevicePosition = null;

function $(id) { return document.getElementById(id); }

function initMap() {
  map = L.map("map").setView([31.326, 75.576], 11);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
}

async function loadPorts() {
  const select = $("deviceIp");
  try {
    const response = await fetch(`${API}/ports`);
    const ports = await response.json();
    select.innerHTML = '<option value="">Select COM port</option>';
    ports.forEach(port => {
      const option = document.createElement("option");
      option.value = port.device;
      option.textContent = `${port.device} — ${port.description}`;
      select.appendChild(option);
    });
    if (!ports.length) select.innerHTML = '<option value="">No serial ports found</option>';
  } catch {
    select.innerHTML = '<option value="">Backend unavailable</option>';
    $("connectionMessage").textContent = "Cannot reach the Python server.";
  }
}

$("refreshPorts").addEventListener("click", loadPorts);

$("connectionForm").addEventListener("submit", async event => {
  event.preventDefault();
  const port = $("deviceIp").value;
  if (!port) return;
  $("connectionMessage").textContent = `Connecting to ${port}...`;
  try {
    const response = await fetch(`${API}/connect`, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({port})
    });
    const result = await response.json();
    $("connectionMessage").textContent = result.message;
    if (!response.ok) throw new Error(result.message);
    $("connectionBadge").textContent = "Connected";
    $("connectionBadge").className = "badge success";
  } catch (error) {
    $("connectionMessage").textContent = error.message || "Connection failed.";
  }
});

$("disconnectButton").addEventListener("click", async () => {
  try {
    await fetch(`${API}/disconnect`, {method: "POST"});
    $("connectionMessage").textContent = "Device disconnected.";
  } catch {}
});

$("destinationForm").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("destinationName").value.trim();
  const lat = Number($("destinationLat").value);
  const lon = Number($("destinationLon").value);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) ||
      lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    $("destinationMessage").textContent = "Enter a valid name, latitude and longitude.";
    return;
  }
  destination = {name, lat, lon};
  if (destinationMarker) map.removeLayer(destinationMarker);
  destinationMarker = L.marker([lat, lon]).addTo(map).bindPopup(`Destination: ${name}`);
  $("destinationMessage").textContent = `Destination configured: ${name}`;
  lastRouteKey = "";
  if (latestDevicePosition) fitToBoth();
  else map.setView([lat, lon], 14);
  updateRouteIfReady();
});

function fitToBoth() {
  if (!latestDevicePosition || !destinationMarker) return;
  map.fitBounds(L.featureGroup([deviceMarker, destinationMarker]).getBounds(), {padding:[35,35]});
}

function updateDeviceLocation(lat, lon) {
  latestDevicePosition = {lat, lon};
  if (deviceMarker) deviceMarker.setLatLng([lat, lon]);
  else deviceMarker = L.marker([lat, lon]).addTo(map).bindPopup("ESP8266 GPS location");
  $("gpsBadge").textContent = "GPS available";
  $("gpsBadge").className = "badge success";
  $("mapMessage").textContent = `Device coordinates: ${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  fitToBoth();
}

async function calculateRoute() {
  if (!latestDevicePosition || !destination) return;
  const {lat, lon} = latestDevicePosition;
  const key = `${lat.toFixed(5)},${lon.toFixed(5)},${destination.lat},${destination.lon}`;
  if (key === lastRouteKey) return;
  lastRouteKey = key;
  $("routeStatus").textContent = "Requesting a suggested road route...";
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${lon},${lat};${destination.lon},${destination.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url);
    if (!response.ok) throw new Error("Routing service unavailable");
    const result = await response.json();
    if (result.code !== "Ok" || !result.routes?.length) throw new Error("No route found");
    const route = result.routes[0];
    if (routeLayer) map.removeLayer(routeLayer);
    routeLayer = L.geoJSON(route.geometry, {style:{color:"#d34d43",weight:6,opacity:.85}}).addTo(map);
    map.fitBounds(routeLayer.getBounds(), {padding:[35,35]});
    $("routeDistance").textContent = `${(route.distance / 1000).toFixed(2)} km`;
    $("routeDuration").textContent = `${Math.ceil(route.duration / 60)} min`;
    $("routeStatus").textContent = "Suggested route calculated. It is not verified for live fire, flood, closures or emergency restrictions.";
    const link = $("googleMapsLink");
    link.href = `https://www.google.com/maps/dir/?api=1&origin=${lat},${lon}&destination=${destination.lat},${destination.lon}&travelmode=driving`;
    link.hidden = false;
  } catch (error) {
    $("routeStatus").textContent = `${error.message}. Check internet access or try again.`;
    lastRouteKey = "";
  }
}

function updateRouteIfReady() {
  if (latestDevicePosition && destination) calculateRoute();
}

async function updateDashboard() {
  try {
    const response = await fetch(`${API}/status?waterThreshold=${DEFAULT_WATER_THRESHOLD}`, {cache:"no-store"});
    if (!response.ok) throw new Error("Backend unavailable");
    const data = await response.json();

    $("connectionBadge").textContent = data.connected ? "Connected" : "Disconnected";
    $("connectionBadge").className = data.connected ? "badge success" : "badge neutral";
    if (!data.connected && data.error) $("connectionMessage").textContent = data.error;

    $("fireValue").textContent = data.fire ? "DETECTED" : (data.fireDO === null ? "Unknown" : "SAFE");
    $("fireValue").style.color = data.fire ? "#c43d36" : "";
    $("fireDetail").textContent = data.fireDO === null ? "Waiting for sensor data" : `Digital output: ${data.fireDO}`;

    $("waterValue").textContent = data.water === null ? "—" : data.water;
    $("waterDetail").textContent = `Raw ADC / 1023 · temporary threshold ${DEFAULT_WATER_THRESHOLD}`;

    $("buzzerValue").textContent = data.alarm ? "ON" : "OFF";
    $("buzzerValue").style.color = data.alarm ? "#c43d36" : "";
    // This is an assumption: the provided serial line does not report LED independently.
    $("ledValue").textContent = data.alarm ? "ON*" : "OFF*";

    if (data.hazard) {
      $("alertBanner").className = "alert-banner danger";
      $("alertTitle").textContent = "Emergency condition detected";
      $("alertMessage").textContent = data.fire && data.waterHazard
        ? "Flame detection and water threshold alert are active."
        : data.fire ? "Flame sensor reports a fire hazard."
        : "Water sensor reading crossed the configured threshold.";
      $("alertState").textContent = "ALERT";
      $("routeStatus").textContent = "Hazard detected. Checking GPS and configured destination...";
      updateRouteIfReady();
    } else {
      $("alertBanner").className = "alert-banner neutral";
      $("alertTitle").textContent = "Monitoring hazards";
      $("alertMessage").textContent = "No hazard currently reported by the configured sensor logic.";
      $("alertState").textContent = "STANDBY";
      $("routeStatus").textContent = "No active hazard. Route planning is on standby.";
      lastRouteKey = "";
      if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
      $("routeDistance").textContent = "—";
      $("routeDuration").textContent = "—";
      $("googleMapsLink").hidden = true;
    }

    if (data.gps && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
      updateDeviceLocation(data.latitude, data.longitude);
    } else {
      latestDevicePosition = null;
      if (deviceMarker) { map.removeLayer(deviceMarker); deviceMarker = null; }
      $("gpsBadge").textContent = "GPS unavailable";
      $("gpsBadge").className = "badge neutral";
      $("mapMessage").textContent = "GPS=NO FIX. Waiting for valid coordinates from the GPS module.";
      if (data.hazard) {
        $("routeStatus").textContent = "Hazard detected, but route planning is unavailable because GPS has no fix. Enter a verified location or restore GPS reception.";
      }
      lastRouteKey = "";
    }

    $("lastUpdated").textContent = data.lastUpdate ? `Last reading: ${data.lastUpdate}` : "Waiting for sensor data";
  } catch {
    $("connectionBadge").textContent = "Backend unavailable";
    $("connectionBadge").className = "badge neutral";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initMap();
  loadPorts();
  updateDashboard();
  setInterval(updateDashboard, 1000);
});
