// Global Map Variables
let map, routingControl;
const restaurantCoords = [19.0760, 72.8777]; // Default Central Kitchen: Mumbai
let customerCoords = [19.1176, 72.9060];     // Default Drop-off (~5 km away)
let activeTimers = [];

// Mapping Food Categories to Kitchen Prep Times
const prepTimeMap = {
    'fast_food': 20,
    'full_meal': 25,
    'beverage': 5,
    'snacks': 10
};

// =========================================================
// 1. DOM INITIALIZATION & EVENT LISTENERS
// =========================================================
document.addEventListener('DOMContentLoaded', () => {
    // Initialize Leaflet Map
    initMap();
    setTimeout(() => { if (map) map.invalidateSize(); }, 500);

    // Form Submission Listener
    const form = document.getElementById('predictionForm');
    if (form) {
        form.addEventListener('submit', handleFormSubmit);
    }

    // Food Category Listener
    const foodCategory = document.getElementById('foodCategory');
    if (foodCategory) {
        foodCategory.addEventListener('change', (e) => {
            const selectedPrep = prepTimeMap[e.target.value] || 15;
            const prepInput = document.getElementById('prep_time');
            const prepValLabel = document.getElementById('prepVal');
            
            if (prepInput) prepInput.value = selectedPrep;
            if (prepValLabel) prepValLabel.innerText = selectedPrep;
        });
    }

    // Mode Switch Listener (Auto / Manual Mode)
    const modeToggle = document.getElementById('modeToggle');
    if (modeToggle) {
        modeToggle.addEventListener('change', handleModeToggle);
    }
});

// =========================================================
// 2. FORM SUBMISSION & BACKEND PREDICTION FETCH
// =========================================================
async function handleFormSubmit(e) {
    e.preventDefault();

    const payload = {
        distance: parseFloat(document.getElementById('distance')?.value || 5.0),
        weather: document.getElementById('weather')?.value || 'Clear',
        traffic: document.getElementById('traffic')?.value || 'Medium',
        time_of_day: document.getElementById('time_of_day')?.value || 'Evening',
        vehicle: document.getElementById('vehicle')?.value || 'Scooter',
        prep_time: parseInt(document.getElementById('prep_time')?.value || 15),
        experience: parseFloat(document.getElementById('experience')?.value || 3.0)
    };

    const etaMinutesEl = document.getElementById('etaMinutes');
    const etaClockEl = document.getElementById('etaClock');

    if (etaMinutesEl) etaMinutesEl.innerText = "⏳";
    if (etaClockEl) etaClockEl.innerText = "Calculating delivery time...";

    try {
        const response = await fetch('/predict', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const result = await response.json();

        if (result.success) {
            // Update ETA Display
            if (etaMinutesEl) etaMinutesEl.innerText = `${result.predicted_time_min} mins`;
            if (etaClockEl) etaClockEl.innerText = `Expected by ${result.estimated_arrival}`;

            // Update Breakdown Progress Bar
            const breakdownBox = document.getElementById('breakdownBox');
            const prepBar = document.getElementById('prepBar');
            const transitBar = document.getElementById('transitBar');

            if (breakdownBox && prepBar && transitBar) {
                breakdownBox.classList.remove('d-none');
                const total = result.predicted_time_min;
                const prepPct = Math.round((result.prep_time / total) * 100);
                const transitPct = Math.max(0, 100 - prepPct);

                prepBar.style.width = `${prepPct}%`;
                prepBar.innerText = `Prep: ${result.prep_time}m`;

                transitBar.style.width = `${transitPct}%`;
                transitBar.innerText = `Transit: ${result.transit_time}m`;
            }

            // Render Dynamic Weather/Traffic Alerts
            const alertContainer = document.getElementById('alertContainer');
            if (alertContainer) {
                alertContainer.innerHTML = '';
                if (result.alerts && result.alerts.length > 0) {
                    result.alerts.forEach(alertText => {
                        const alertDiv = document.createElement('div');
                        alertDiv.className = 'alert alert-warning py-2 px-3 small mb-2';
                        alertDiv.innerText = alertText;
                        alertContainer.appendChild(alertDiv);
                    });
                }
            }

            // Trigger Real-Time Order Tracking Timeline Simulation
            runOrderTrackingSimulation(result.prep_time, result.predicted_time_min);

        } else {
            alert(`Error: ${result.error}`);
        }
    } catch (err) {
        console.error("Fetch Error:", err);
        alert("Could not connect to Flask backend.");
    }
}

// =========================================================
// 3. AUTO / MANUAL MODE SWITCH LOGIC
// =========================================================
async function handleModeToggle(e) {
    const isAuto = e.target.checked;
    const modeTitle = document.getElementById('modeTitle');
    const modeSub = document.getElementById('modeSub');

    const inputsToToggle = ['weather', 'traffic', 'time_of_day', 'prep_time', 'experience'];

    if (isAuto) {
        if (modeTitle) modeTitle.innerText = "🤖 Customer Mode (Auto-Detected)";
        if (modeSub) modeSub.innerText = "Live weather, traffic, & prep time fetched automatically!";

        // Disable inputs during auto mode
        inputsToToggle.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = true;
        });

        try {
            if (modeSub) modeSub.innerText = "⚡ Fetching live weather & traffic conditions...";
            const res = await fetch('/get-live-context?city=Mumbai');
            const liveData = await res.json();

            if (liveData.success) {
                if (document.getElementById('weather')) document.getElementById('weather').value = liveData.weather;
                if (document.getElementById('traffic')) document.getElementById('traffic').value = liveData.traffic;
                if (document.getElementById('time_of_day')) document.getElementById('time_of_day').value = liveData.time_of_day;

                const cat = document.getElementById('foodCategory')?.value || 'fast_food';
                const prep = prepTimeMap[cat] || 15;
                if (document.getElementById('prep_time')) document.getElementById('prep_time').value = prep;
                if (document.getElementById('prepVal')) document.getElementById('prepVal').innerText = prep;

                if (modeSub) modeSub.innerText = `✅ Auto-filled: ${liveData.weather} Weather | ${liveData.traffic} Traffic | ${liveData.time_of_day}`;
            }
        } catch (err) {
            console.error("Auto mode fetch error:", err);
            if (modeSub) modeSub.innerText = "⚠️ Failed to fetch live data; using defaults.";
        }
    } else {
        if (modeTitle) modeTitle.innerText = "🎮 Simulator Mode (Manual)";
        if (modeSub) modeSub.innerText = "Adjust sliders manually to test scenarios";

        inputsToToggle.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = false;
        });
    }
}

// =========================================================
// 4. LIVE ORDER TRACKING SIMULATION ENGINE
// =========================================================
function runOrderTrackingSimulation(prepTime, totalTime) {
    activeTimers.forEach(timer => clearTimeout(timer));
    activeTimers = [];

    const trackingContainer = document.getElementById('trackingContainer');
    if (!trackingContainer) return;

    trackingContainer.classList.remove('d-none');

    const step1 = document.getElementById('step1');
    const step2 = document.getElementById('step2');
    const step3 = document.getElementById('step3');

    const step1Icon = document.getElementById('step1Icon');
    const step2Icon = document.getElementById('step2Icon');
    const step3Icon = document.getElementById('step3Icon');

    // Reset Timeline Steps
    [step1, step2, step3].forEach(step => {
        if (step) step.className = "d-flex align-items-center mb-3 opacity-50";
    });
    [step1Icon, step2Icon, step3Icon].forEach(icon => {
        if (icon) icon.className = "badge rounded-circle bg-secondary p-2 me-3";
    });

    // Step 1: Active Immediately
    if (step1 && step1Icon) {
        step1.className = "d-flex align-items-center mb-3 opacity-100 fw-bold";
        step1Icon.className = "badge rounded-circle bg-active-step p-2 me-3";
        const status1 = document.getElementById('step1Status');
        if (status1) status1.innerText = `Active: Cooking food (0 – ${prepTime} min stage)`;
    }

    // Step 2: Active after 3 seconds
    const timer1 = setTimeout(() => {
        if (step1 && step1Icon) {
            step1.className = "d-flex align-items-center mb-3 opacity-100 text-success";
            step1Icon.className = "badge rounded-circle bg-completed-step p-2 me-3";
            const status1 = document.getElementById('step1Status');
            if (status1) status1.innerText = "✅ Completed: Order prepared";
        }

        if (step2 && step2Icon) {
            step2.className = "d-flex align-items-center mb-3 opacity-100 fw-bold";
            step2Icon.className = "badge rounded-circle bg-active-step p-2 me-3";
            const status2 = document.getElementById('step2Status');
            if (status2) status2.innerText = `Active: Courier driving to address (${prepTime} – ${Math.max(prepTime, totalTime - 5)} min stage)`;
        }
    }, 3000);

    // Step 3: Active after 7 seconds
    const timer2 = setTimeout(() => {
        if (step2 && step2Icon) {
            step2.className = "d-flex align-items-center mb-3 opacity-100 text-success";
            step2Icon.className = "badge rounded-circle bg-completed-step p-2 me-3";
            const status2 = document.getElementById('step2Status');
            if (status2) status2.innerText = "✅ Completed: Courier nearby";
        }

        if (step3 && step3Icon) {
            step3.className = "d-flex align-items-center opacity-100 fw-bold";
            step3Icon.className = "badge rounded-circle bg-active-step p-2 me-3";
            const status3 = document.getElementById('step3Status');
            if (status3) status3.innerText = `Active: Driver arriving at drop-off point!`;
        }
    }, 7000);

    activeTimers.push(timer1, timer2);
}

// =========================================================
// 5. INTERACTIVE LEAFLET MAP & ROUTING MACHINE
// =========================================================
function initMap() {
    const mapElement = document.getElementById('map');
    if (!mapElement) return;

    // 1. Center Map on Central Kitchen
    map = L.map('map').setView(restaurantCoords, 12);

    // 2. Set OpenStreetMap Tile Layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);

    // 3. Custom Map Icons
    const restaurantIcon = L.icon({
        iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [1, -34],
        shadowSize: [41, 41]
    });

    const customerIcon = L.icon({
        iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [1, -34],
        shadowSize: [41, 41]
    });

    // 4. Initial Restaurant Marker
    L.marker(restaurantCoords, { icon: restaurantIcon })
        .addTo(map)
        .bindPopup("<b>🍔 Central Kitchen / Restaurant</b>")
        .openPopup();

    // 5. Create Leaflet Routing Control
    routingControl = L.Routing.control({
        waypoints: [
            L.latLng(restaurantCoords[0], restaurantCoords[1]),
            L.latLng(customerCoords[0], customerCoords[1])
        ],
        lineOptions: {
            styles: [{ color: '#dc3545', opacity: 0.8, weight: 6 }]
        },
        createMarker: function(i, waypoint, n) {
            if (i === 0) return L.marker(waypoint.latLng, { icon: restaurantIcon });
            if (i === n - 1) return L.marker(waypoint.latLng, { icon: customerIcon }).bindPopup("<b>📍 Customer Drop-off</b>");
            return null;
        },
        addWaypoints: false,
        draggableWaypoints: false,
        fitSelectedRoutes: true
    }).addTo(map);

    // 6. Listen for Route Calculation & Pass Distance to Form Input
    routingControl.on('routesfound', function(e) {
        const routes = e.routes;
        const summary = routes[0].summary;
        
        // Convert distance to km
        const distanceKm = (summary.totalDistance / 1000).toFixed(1);

        const distInput = document.getElementById('distance');
        const badge = document.getElementById('mapDistanceBadge');

        if (distInput) distInput.value = distanceKm;
        if (badge) badge.innerText = `Calculated Distance: ${distanceKm} km`;
    });

    // 7. Update Destination on Map Click
    map.on('click', function(e) {
        const newLat = e.latlng.lat;
        const newLng = e.latlng.lng;

        routingControl.setWaypoints([
            L.latLng(restaurantCoords[0], restaurantCoords[1]),
            L.latLng(newLat, newLng)
        ]);
    });
}

// Utility Helper: Optional Preset Applicator
function applyPreset(distance, weather, traffic, timeOfDay, vehicle, prepTime, experience) {
    if (document.getElementById('distance')) document.getElementById('distance').value = distance;
    if (document.getElementById('mapDistanceBadge')) document.getElementById('mapDistanceBadge').innerText = `Calculated Distance: ${distance} km`;
    if (document.getElementById('weather')) document.getElementById('weather').value = weather;
    if (document.getElementById('traffic')) document.getElementById('traffic').value = traffic;
    if (document.getElementById('time_of_day')) document.getElementById('time_of_day').value = timeOfDay;
    if (document.getElementById('vehicle')) document.getElementById('vehicle').value = vehicle;
    if (document.getElementById('prep_time')) document.getElementById('prep_time').value = prepTime;
    if (document.getElementById('prepVal')) document.getElementById('prepVal').innerText = prepTime;
    if (document.getElementById('experience')) document.getElementById('experience').value = experience;
    if (document.getElementById('expVal')) document.getElementById('expVal').innerText = experience;
}
