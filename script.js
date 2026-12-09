// ==========================================
// 1. State & Constants
// ==========================================
const STORAGE_KEY = "qr_spot_map_data_v1";
let spots = [];
let markers = {};
let userLocation = null;
let userMarker = null;
let html5QrCode = null;
let isCameraRunning = false;

// DOM Elements
const fileInput = document.getElementById("qr-file-input");
const cameraBtn = document.getElementById("camera-btn");
const stopCameraBtn = document.getElementById("stop-camera-btn");
const cameraWrapper = document.getElementById("camera-wrapper");
const messageBox = document.getElementById("message-box");
const spotListEl = document.getElementById("spot-list");
const spotCountEl = document.getElementById("spot-count");
const currentLocBtn = document.getElementById("current-loc-btn");
const fitAllBtn = document.getElementById("fit-all-btn");

// ==========================================
// 2. Initialize Leaflet Map (GSI Japan Tiles)
// ==========================================
const map = L.map("map").setView([34.6873, 135.5259], 12);

L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", {
  attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank">国土地理院</a>',
  maxZoom: 18
}).addTo(map);

// Layer groups for pins and dashed route line
const markerLayer = L.layerGroup().addTo(map);
const routeLayer = L.layerGroup().addTo(map);

// ==========================================
// 3. Utility Functions
// ==========================================

// Show status or error message
function showMessage(text, type = "success") {
  messageBox.textContent = text;
  messageBox.className = `message-box ${type}`;
  messageBox.classList.remove("hidden");
}

// Format Date object as "YYYY/MM/DD HH:MM"
function formatDateTime(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  const hh = String(dateObj.getHours()).padStart(2, "0");
  const mm = String(dateObj.getMinutes()).padStart(2, "0");
  return `${y}/${m}/${d} ${hh}:${mm}`;
}

// Calculate distance between two coordinates (Haversine formula)
function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const meters = R * c;

  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

// Save & Load localStorage
function saveSpots() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(spots));
}

function loadSpots() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      spots = JSON.parse(saved);
    } catch (e) {
      spots = [];
    }
  }
}

// ==========================================
// 4. Parse QR Text & Register Spot
// ==========================================

// Step 6: Parse "Name,Lat,Lng" into an object or return null
function parseQrText(text) {
  if (!text || typeof text !== "string") return null;

  const parts = text.split(",");
  if (parts.length !== 3) return null;

  const name = parts[0].trim();
  const lat = Number(parts[1].trim());
  const lng = Number(parts[2].trim());

  if (!name || isNaN(lat) || isNaN(lng)) {
    return null;
  }

  // Basic valid coordinate bounds check
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }

  return { name, lat, lng };
}

// Step 7: Register parsed spot
function handleDecodedQr(decodedText) {
  console.log("QR Result:", decodedText);
  const parsed = parseQrText(decodedText);
  console.log("Parsed Object:", parsed);

  if (!parsed) {
    showMessage("エラー：正しいスポットのQRコードではありません。", "error");
    return;
  }

  // Prevent duplicate names
  const isDuplicate = spots.some((spot) => spot.name === parsed.name);
  if (isDuplicate) {
    showMessage(`「${parsed.name}」はもう登録されています。`, "error");
    return;
  }

  const newSpot = {
    id: Date.now().toString(),
    name: parsed.name,
    lat: parsed.lat,
    lng: parsed.lng,
    time: formatDateTime(new Date())
  };

  spots.push(newSpot);
  saveSpots();
  renderAll(newSpot.id);
  showMessage(`「${newSpot.name}」を登録しました！`, "success");
}

// ==========================================
// 5. Render Map Pins, Route Line & Spot List
// ==========================================
function renderMap(focusSpotId = null) {
  markerLayer.clearLayers();
  routeLayer.clearLayers();
  markers = {};

  const latLngs = [];

  spots.forEach((spot, index) => {
    const number = index + 1;
    const latLng = [spot.lat, spot.lng];
    latLngs.push(latLng);

    const popupContent = `
      <div class="popup-title">${number}. ${spot.name}</div>
      <div class="popup-time">${spot.time}</div>
    `;

    const marker = L.marker(latLng)
      .bindPopup(popupContent)
      .addTo(markerLayer);

    markers[spot.id] = marker;
  });

  // Draw dashed orange line connecting spots in registration order
  if (latLngs.length >= 2) {
    L.polyline(latLngs, {
      color: "#e67e22",
      weight: 3,
      dashArray: "6, 8",
      opacity: 0.85
    }).addTo(routeLayer);
  }

  // Focus on newly registered spot
  if (focusSpotId && markers[focusSpotId]) {
    const targetSpot = spots.find((s) => s.id === focusSpotId);
    if (targetSpot) {
      map.setView([targetSpot.lat, targetSpot.lng], 13);
      markers[focusSpotId].openPopup();
    }
  }
}

// Step 8 & 9: Render Spot List and Delete Action
function renderList() {
  spotListEl.innerHTML = "";
  spotCountEl.textContent = `${spots.length} 件`;

  if (spots.length === 0) {
    const emptyLi = document.createElement("li");
    emptyLi.className = "empty-message";
    emptyLi.textContent = "まだスポットが登録されていません。";
    spotListEl.appendChild(emptyLi);
    return;
  }

  spots.forEach((spot, index) => {
    const li = document.createElement("li");
    li.className = "spot-item";

    // Left info block
    const infoDiv = document.createElement("div");
    infoDiv.className = "spot-info";

    const titleDiv = document.createElement("div");
    titleDiv.className = "spot-title";
    titleDiv.textContent = `${index + 1}. ${spot.name}`;

    const timeDiv = document.createElement("div");
    timeDiv.className = "spot-time";
    timeDiv.textContent = `登録：${spot.time}`;

    infoDiv.appendChild(titleDiv);
    infoDiv.appendChild(timeDiv);

    // Distance from current location if available
    if (userLocation) {
      const distDiv = document.createElement("div");
      distDiv.className = "spot-distance";
      const distStr = calculateDistance(
        userLocation.lat,
        userLocation.lng,
        spot.lat,
        spot.lng
      );
      distDiv.textContent = `現在地から ${distStr}`;
      infoDiv.appendChild(distDiv);
    }

    // Right buttons block
    const actionsDiv = document.createElement("div");
    actionsDiv.className = "spot-actions";

    const viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "btn btn-light";
    viewBtn.textContent = "地図で見る";
    viewBtn.addEventListener("click", () => {
      map.setView([spot.lat, spot.lng], 15);
      if (markers[spot.id]) {
        markers[spot.id].openPopup();
      }
      // On mobile, smoothly scroll to the map
      if (window.innerWidth <= 860) {
        document.getElementById("map").scrollIntoView({ behavior: "smooth" });
      }
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger";
    deleteBtn.textContent = "削除";
    deleteBtn.addEventListener("click", () => {
      if (confirm(`「${spot.name}」を削除しますか？`)) {
        spots = spots.filter((item) => item.id !== spot.id);
        saveSpots();
        renderAll();
        showMessage(`「${spot.name}」を削除しました。`, "info");
      }
    });

    actionsDiv.appendChild(viewBtn);
    actionsDiv.appendChild(deleteBtn);

    li.appendChild(infoDiv);
    li.appendChild(actionsDiv);
    spotListEl.appendChild(li);
  });
}

function renderAll(focusSpotId = null) {
  renderMap(focusSpotId);
  renderList();
}

// ==========================================
// 6. QR Image File Scanning (Step 5)
// ==========================================
fileInput.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;

  // Stop camera if currently running
  if (isCameraRunning) {
    await stopCamera();
  }

  const fileScanner = new Html5Qrcode("file-reader");
  try {
    const decodedText = await fileScanner.scanFile(file, true);
    handleDecodedQr(decodedText);
  } catch (err) {
    console.error("QR Scan Error:", err);
    showMessage("エラー：QRコードを読み取れませんでした。", "error");
  } finally {
    fileScanner.clear();
    fileInput.value = ""; // Allow selecting the same file again
  }
});

// ==========================================
// 7. Camera QR Scanning
// ==========================================
async function startCamera() {
  if (isCameraRunning) return;

  cameraWrapper.classList.remove("hidden");
  html5QrCode = new Html5Qrcode("reader");

  try {
    await html5QrCode.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (decodedText) => {
        await stopCamera();
        handleDecodedQr(decodedText);
      },
      () => {
        // Ignore frame-by-frame scan misses
      }
    );
    isCameraRunning = true;
  } catch (err) {
    console.error("Camera Error:", err);
    cameraWrapper.classList.add("hidden");
    showMessage("カメラを起動できませんでした。権限やHTTPS接続を確認してください。", "error");
  }
}

async function stopCamera() {
  if (html5QrCode && isCameraRunning) {
    try {
      await html5QrCode.stop();
      html5QrCode.clear();
    } catch (e) {
      console.error(e);
    }
  }
  isCameraRunning = false;
  cameraWrapper.classList.add("hidden");
}

cameraBtn.addEventListener("click", startCamera);
stopCameraBtn.addEventListener("click", stopCamera);

// ==========================================
// 8. Geolocation & Map Controls
// ==========================================
function updateUserLocation(moveMap = false) {
  if (!navigator.geolocation) {
    if (moveMap) {
      showMessage("お使いのブラウザは位置情報に対応していません。", "error");
    }
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      userLocation = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude
      };

      if (userMarker) {
        map.removeLayer(userMarker);
      }

      userMarker = L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 8,
        fillColor: "#2563eb",
        color: "#ffffff",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9
      })
        .bindPopup("現在地")
        .addTo(map);

      if (moveMap) {
        map.setView([userLocation.lat, userLocation.lng], 14);
        userMarker.openPopup();
      }

      // Refresh list to display "現在地から ○○ km"
      renderList();
    },
    (err) => {
      console.warn("Geolocation unavailable:", err.message);
      if (moveMap) {
        showMessage("現在地を取得できませんでした。位置情報の許可を確認してください。", "error");
      }
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

currentLocBtn.addEventListener("click", () => {
  updateUserLocation(true);
});

fitAllBtn.addEventListener("click", () => {
  if (spots.length === 0) {
    showMessage("表示するスポットがありません。", "info");
    return;
  }
  const bounds = L.latLngBounds(spots.map((s) => [s.lat, s.lng]));
  map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
});

// ==========================================
// 9. App Startup
// ==========================================
loadSpots();
renderAll();
updateUserLocation(false);