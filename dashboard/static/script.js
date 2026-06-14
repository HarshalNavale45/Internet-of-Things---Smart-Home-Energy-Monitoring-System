/**
 * @file script.js
 * @brief VoltSphere Frontend Dashboard Logic & ESP32 Hardware Simulation
 * 
 * Integrates real-time dashboard telemetry, dynamic charts, virtual load profiles,
 * and a fully interactive browser-based ESP32 circuit simulation using wokwi-elements
 * Web Components and SVG wires generated dynamically from a local diagram.json schema.
 */

document.addEventListener('DOMContentLoaded', () => {
    // --------------------------------------------------
    // 1. HARDWARE SIMULATION SCHEMA (DIAGRAM.JSON)
    // --------------------------------------------------
    const diagram = {
        "version": 1,
        "parts": [
            { "type": "wokwi-esp32-devkit-v1", "id": "esp", "top": 120, "left": 50 },
            { "type": "wokwi-ssd1306", "id": "oled", "top": 40, "left": 350 },
            { "type": "wokwi-relay-module", "id": "relay", "top": 40, "left": 580 },
            { "type": "wokwi-led", "id": "led", "top": 250, "left": 350, "attrs": { "color": "red" } },
            { "type": "wokwi-buzzer", "id": "buzzer", "top": 250, "left": 480 },
            { "type": "wokwi-potentiometer", "id": "pot_current", "top": 320, "left": 50 },
            { "type": "wokwi-potentiometer", "id": "pot_voltage", "top": 320, "left": 180 }
        ],
        "connections": [
            // I2C OLED display lines
            [ "esp:GND.1", "oled:GND", "black" ],
            [ "esp:3V3", "oled:VCC", "red" ],
            [ "esp:21", "oled:SDA", "blue" ],
            [ "esp:22", "oled:SCL", "yellow" ],
            
            // Safety Relay control lines
            [ "esp:GND.2", "relay:GND", "black" ],
            [ "esp:VIN", "relay:VCC", "red" ],
            [ "esp:25", "relay:IN", "green" ],
            
            // Active Buzzer alarm lines
            [ "esp:GND.2", "buzzer:GND", "black" ],
            [ "esp:27", "buzzer:SIG", "orange" ],
            
            // LED Warning indicator
            [ "esp:GND.1", "led:C", "black" ],
            [ "esp:26", "led:A", "purple" ],
            
            // ACS712 Current Sensor simulated output (Potentiometer 1)
            [ "esp:GND.1", "pot_current:GND", "black" ],
            [ "esp:3V3", "pot_current:VCC", "red" ],
            [ "esp:34", "pot_current:SIG", "cyan" ],
            
            // ZMPT101B Voltage Sensor simulated output (Potentiometer 2)
            [ "esp:GND.2", "pot_voltage:GND", "black" ],
            [ "esp:3V3", "pot_voltage:VCC", "red" ],
            [ "esp:35", "pot_voltage:SIG", "magenta" ]
        ]
    };

    // Component visual pin offsets relative to top-left corner
    const PIN_MAP = {
        "wokwi-esp32-devkit-v1": {
            // Left Pin Column
            "3V3":   { x: 5, y: 15 },
            "EN":    { x: 5, y: 24 },
            "VP":    { x: 5, y: 33 },
            "VN":    { x: 5, y: 42 },
            "34":    { x: 5, y: 51 },
            "35":    { x: 5, y: 60 },
            "32":    { x: 5, y: 69 },
            "33":    { x: 5, y: 78 },
            "25":    { x: 5, y: 87 },
            "26":    { x: 5, y: 96 },
            "27":    { x: 5, y: 105 },
            "14":    { x: 5, y: 114 },
            "12":    { x: 5, y: 123 },
            "13":    { x: 5, y: 132 },
            "GND.1": { x: 5, y: 141 },
            "VIN":   { x: 5, y: 150 },
            // Right Pin Column
            "GND.2": { x: 91, y: 15 },
            "TX":    { x: 91, y: 24 },
            "RX":    { x: 91, y: 33 },
            "22":    { x: 91, y: 42 },
            "21":    { x: 91, y: 51 },
            "19":    { x: 91, y: 60 },
            "18":    { x: 91, y: 69 },
            "5":     { x: 91, y: 78 },
            "17":    { x: 91, y: 87 },
            "16":    { x: 91, y: 96 },
            "4":     { x: 91, y: 105 },
            "0":     { x: 91, y: 114 },
            "2":     { x: 91, y: 123 },
            "15":    { x: 91, y: 132 },
            "8":     { x: 91, y: 141 },
            "7":     { x: 91, y: 150 }
        },
        "wokwi-ssd1306": {
            "GND": { x: 18, y: 4 },
            "VCC": { x: 38, y: 4 },
            "SCL": { x: 58, y: 4 },
            "SDA": { x: 78, y: 4 }
        },
        "wokwi-relay-module": {
            "GND": { x: 14, y: 45 },
            "IN":  { x: 35, y: 45 },
            "VCC": { x: 56, y: 45 },
            "NO":  { x: 14, y: 5 },
            "COM": { x: 35, y: 5 },
            "NC":  { x: 56, y: 5 }
        },
        "wokwi-led": {
            "A": { x: 6, y: 27 },
            "C": { x: 14, y: 27 }
        },
        "wokwi-buzzer": {
            "GND": { x: 10, y: 35 },
            "SIG": { x: 30, y: 35 }
        },
        "wokwi-potentiometer": {
            "GND": { x: 8, y: 45 },
            "SIG": { x: 20, y: 45 },
            "VCC": { x: 32, y: 45 }
        }
    };

    // --------------------------------------------------
    // 2. STATE INITIALIZATIONS
    // --------------------------------------------------
    let chart = null;
    const chartMaxPoints = 25;
    let audioCtx = null;
    let alarmInterval = null;
    
    // Live Dashboard Telemetry State
    let isDemoMode = false;
    const demoState = {
        voltage: 220.0,
        base_voltage: 220.0,
        current: 0.0,
        power: 0.0,
        energy: 0.0,
        cost: 0.0,
        power_factor: 1.0,
        relay_status: true,
        overload: false,
        overload_threshold: 2500,
        appliances: {
            "Refrigerator": true,
            "Air Conditioner": false,
            "Microwave": false,
            "Smart Lights": true,
            "OLED TV": false,
            "EV Charger": false
        }
    };

    const applianceLoads = {
        "Refrigerator": { power: 180.0, pf: 0.82 },
        "Air Conditioner": { power: 1600.0, pf: 0.78 },
        "Microwave": { power: 1200.0, pf: 0.95 },
        "Smart Lights": { power: 80.0, pf: 1.0 },
        "OLED TV": { power: 150.0, pf: 0.92 },
        "EV Charger": { power: 3300.0, pf: 0.98 }
    };

    let demoLogs = [];

    // Hardware Simulation Control States
    let isSimActive = false;
    let simInterval = null;
    const simState = {
        voltage: 220.0,
        current: 5.0,
        power: 1100.0,
        relay_status: true,
        overload: false
    };

    // --------------------------------------------------
    // 3. UI ELEMENT SELECTIONS
    // --------------------------------------------------
    const metricVoltage = document.getElementById('metric-voltage');
    const metricCurrent = document.getElementById('metric-current');
    const metricPower = document.getElementById('metric-power');
    const metricEnergy = document.getElementById('metric-energy');
    const metricCost = document.getElementById('metric-cost');
    const metricPfSubtext = document.getElementById('metric-pf-subtext');
    
    const relayIndicator = document.getElementById('relay-indicator');
    const loadState = document.getElementById('load-state');
    const overloadBanner = document.getElementById('overload-banner');
    const btnResetRelay = document.getElementById('btn-reset-relay');
    const logsTbody = document.getElementById('logs-tbody');

    const sliders = {
        voltage: {
            input: document.getElementById('slider-base-voltage'),
            label: document.getElementById('val-base-voltage')
        },
        threshold: {
            input: document.getElementById('slider-threshold'),
            label: document.getElementById('val-threshold')
        }
    };

    const applianceSwitches = {
        "Refrigerator": document.getElementById('switch-refrigerator'),
        "Air Conditioner": document.getElementById('switch-ac'),
        "Microwave": document.getElementById('switch-microwave'),
        "Smart Lights": document.getElementById('switch-lights'),
        "OLED TV": document.getElementById('switch-tv'),
        "EV Charger": document.getElementById('switch-ev')
    };

    // Hardware Simulation UI Components
    const simCanvas = document.getElementById('sim-canvas');
    const simWiresCanvas = document.getElementById('sim-wires-canvas');
    const btnToggleSim = document.getElementById('btn-toggle-sim');
    const btnScrollSim = document.getElementById('btn-scroll-sim');
    const simSliderVolt = document.getElementById('sim-slider-volt');
    const simSliderCurr = document.getElementById('sim-slider-curr');
    const lblSimVolt = document.getElementById('lbl-sim-volt');
    const lblSimCurr = document.getElementById('lbl-sim-curr');

    // Smooth Scroll down to simulation workspace
    if (btnScrollSim) {
        btnScrollSim.addEventListener('click', () => {
            const target = document.getElementById('hardware-simulation');
            if (target) {
                target.scrollIntoView({ behavior: 'smooth' });
            }
        });
    }

    // --------------------------------------------------
    // 4. RENDERING CIRCUITS & WIRES
    // --------------------------------------------------
    function renderCircuit() {
        if (!simCanvas) return;
        simCanvas.innerHTML = '';
        
        // Append all visual parts
        diagram.parts.forEach(part => {
            const el = document.createElement(part.type);
            el.id = part.id;
            el.style.position = 'absolute';
            el.style.left = `${part.left}px`;
            el.style.top = `${part.top}px`;
            
            if (part.attrs) {
                Object.keys(part.attrs).forEach(key => {
                    el.setAttribute(key, part.attrs[key]);
                });
            }
            simCanvas.appendChild(el);
        });

        // Add visual OLED Screen overlay for high-fidelity custom readout
        const oledPart = diagram.parts.find(p => p.type === 'wokwi-ssd1306');
        if (oledPart) {
            const oledOverlay = document.createElement('div');
            oledOverlay.id = 'sim-oled-overlay';
            oledOverlay.className = 'oled-screen-overlay';
            oledOverlay.style.left = `${oledPart.left + 10}px`;
            oledOverlay.style.top = `${oledPart.top + 16}px`;
            oledOverlay.style.width = '80px';
            oledOverlay.style.height = '38px';
            oledOverlay.innerHTML = `
                <div style="font-weight:bold;color:#22d3ee;border-bottom:1px solid rgba(6,182,212,0.3);font-size:7px;">VoltSphere IoT</div>
                <div style="margin-top:2px;font-size:6.5px;color:#94a3b8;">SYSTEM OFFLINE</div>
                <div style="font-size:6px;color:#64748b;">CLICK START TO BOOT</div>
            `;
            simCanvas.appendChild(oledOverlay);
        }

        // Delay wire rendering slightly to let Web Components render/mount
        setTimeout(drawWires, 150);
    }

    function drawWires() {
        if (!simWiresCanvas) return;
        simWiresCanvas.innerHTML = '';

        diagram.connections.forEach(conn => {
            const [from, to, color] = conn;
            const [fromId, fromPin] = from.split(':');
            const [toId, toPin] = to.split(':');

            const fromEl = document.getElementById(fromId);
            const toEl = document.getElementById(toId);

            if (!fromEl || !toEl) return;

            const fromType = fromEl.tagName.toLowerCase();
            const toType = toEl.tagName.toLowerCase();

            const offset1 = PIN_MAP[fromType]?.[fromPin] || { x: 10, y: 10 };
            const offset2 = PIN_MAP[toType]?.[toPin] || { x: 10, y: 10 };

            const x1 = fromEl.offsetLeft + offset1.x;
            const y1 = fromEl.offsetTop + offset1.y;
            const x2 = toEl.offsetLeft + offset2.x;
            const y2 = toEl.offsetTop + offset2.y;

            // Draw clean, smooth Bezier curves
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            const dx = Math.abs(x2 - x1);
            const dy = Math.abs(y2 - y1);
            const cp1x = x1 + (x2 > x1 ? dx * 0.35 : -dx * 0.35);
            const cp1y = y1 + (y2 > y1 ? dy * 0.05 : -dy * 0.05);
            const cp2x = x2 + (x2 > x1 ? -dx * 0.35 : dx * 0.35);
            const cp2y = y2 + (y2 > y1 ? -dy * 0.05 : dy * 0.05);

            const dStr = `M ${x1} ${y1} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${x2} ${y2}`;
            path.setAttribute("d", dStr);
            path.setAttribute("stroke", color);
            path.setAttribute("stroke-width", "2.2");
            path.setAttribute("fill", "none");
            path.setAttribute("class", "sim-wire");
            simWiresCanvas.appendChild(path);
        });
    }

    // --------------------------------------------------
    // 5. WEB AUDIO ALARM SYNTHESIZER
    // --------------------------------------------------
    function playAlarmSound() {
        try {
            if (!audioCtx) {
                audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
            if (audioCtx.state === 'suspended') {
                audioCtx.resume();
            }

            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(880, audioCtx.currentTime); // 880Hz Beep
            
            gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);

            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start();
            osc.stop(audioCtx.currentTime + 0.18);
        } catch (e) {
            console.warn("Audio Context blocked by browser policy:", e);
        }
    }

    function startAlarm() {
        if (!alarmInterval) {
            playAlarmSound();
            alarmInterval = setInterval(playAlarmSound, 600);
        }
    }

    function defuseAlarm() {
        if (alarmInterval) {
            clearInterval(alarmInterval);
            alarmInterval = null;
        }
    }

    // --------------------------------------------------
    // 6. CHART.JS CONFIGURATION
    // --------------------------------------------------
    function initializeChart() {
        const chartCanvas = document.getElementById('powerChart');
        if (!chartCanvas) return;
        const ctx = chartCanvas.getContext('2d');
        
        const gradient = ctx.createLinearGradient(0, 0, 0, 300);
        gradient.addColorStop(0, 'rgba(6, 182, 212, 0.35)');
        gradient.addColorStop(1, 'rgba(6, 182, 212, 0.00)');

        chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: 'Active Power Draw',
                    data: [],
                    borderColor: '#06b6d4',
                    borderWidth: 3,
                    pointBackgroundColor: '#06b6d4',
                    pointBorderColor: 'rgba(255, 255, 255, 0.8)',
                    pointRadius: 0,
                    pointHoverRadius: 6,
                    fill: true,
                    backgroundColor: gradient,
                    tension: 0.35
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        mode: 'index',
                        intersect: false,
                        backgroundColor: '#0f172a',
                        titleColor: '#94a3b8',
                        bodyColor: '#f8fafc',
                        borderColor: '#334155',
                        borderWidth: 1,
                        padding: 10,
                        bodyFont: { family: 'Plus Jakarta Sans' },
                        titleFont: { family: 'Plus Jakarta Sans', weight: 'bold' }
                    }
                },
                scales: {
                    x: {
                        grid: { color: 'rgba(255, 255, 255, 0.03)' },
                        ticks: { color: '#64748b', font: { family: 'Plus Jakarta Sans', size: 10 } }
                    },
                    y: {
                        grid: { color: 'rgba(255, 255, 255, 0.03)' },
                        ticks: { color: '#64748b', font: { family: 'Plus Jakarta Sans', size: 10 } },
                        suggestedMin: 0,
                        suggestedMax: 3000
                    }
                }
            }
        });
    }

    function updateChart(powerValue) {
        if (!chart) return;

        const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        
        chart.data.labels.push(timeLabel);
        chart.data.datasets[0].data.push(powerValue);

        if (chart.data.labels.length > chartMaxPoints) {
            chart.data.labels.shift();
            chart.data.datasets[0].data.shift();
        }

        chart.update('none');
    }

    // --------------------------------------------------
    // 7. HARDWARE FIRMWARE SIMULATION CYCLE
    // --------------------------------------------------
    function syncSimulationControls() {
        const vVal = parseFloat(simSliderVolt.value);
        const cVal = parseFloat(simSliderCurr.value);
        
        lblSimVolt.textContent = `${vVal} V`;
        lblSimCurr.textContent = `${cVal.toFixed(1)} A`;

        // Sync Wokwi Potentiometer elements rotation
        const potCurr = document.getElementById('pot_current');
        const potVolt = document.getElementById('pot_voltage');
        if (potCurr) potCurr.value = (cVal / 20) * 1023;
        if (potVolt) potVolt.value = ((vVal - 150) / 130) * 1023;
    }

    function runSimulationStep() {
        if (!isSimActive) return;

        const voltageVal = parseFloat(simSliderVolt.value);
        const currentVal = parseFloat(simSliderCurr.value);
        
        // Power factor for complex home load
        const powerFactor = 0.85; 
        const apparentPower = voltageVal * currentVal;
        const activePower = apparentPower * powerFactor;
        
        const thresholdVal = parseFloat(sliders.threshold.input.value);

        // Check if overload threshold breached
        if (simState.relay_status && activePower > thresholdVal) {
            simState.relay_status = false;
            simState.overload = true;
        }

        simState.voltage = voltageVal;
        simState.current = simState.relay_status ? currentVal : 0.0;
        simState.power = simState.relay_status ? activePower : 0.0;

        // Toggle visual indicators based on state
        const led = document.getElementById('led');
        const buzzer = document.getElementById('buzzer');
        const relay = document.getElementById('relay');

        if (led) led.value = !simState.relay_status;
        if (buzzer) buzzer.value = !simState.relay_status;
        if (relay) relay.value = simState.relay_status; 

        // Update visual OLED overlay
        const oled = document.getElementById('sim-oled-overlay');
        if (oled) {
            if (!simState.relay_status) {
                oled.innerHTML = `
                    <div style="font-weight:bold;color:#f87171;border-bottom:1px solid rgba(239,68,68,0.3);font-size:7px;">CRITICAL TRIP</div>
                    <div style="margin-top:2px;color:#ef4444;font-size:6.5px;">OVERLOAD TRIPPED</div>
                    <div style="font-size:6px;color:#fbbf24;">RESET SAFETY RELAY</div>
                `;
                startAlarm();
            } else {
                oled.innerHTML = `
                    <div style="font-weight:bold;color:#22d3ee;border-bottom:1px solid rgba(6,182,212,0.3);font-size:7px;">VoltSphere ESP32</div>
                    <div style="margin-top:2px;font-size:6.5px;">V: ${simState.voltage.toFixed(1)} V</div>
                    <div style="font-size:6.5px;">I: ${simState.current.toFixed(2)} A</div>
                    <div style="font-size:6.5px;">P: ${simState.power.toFixed(1)} W</div>
                `;
                defuseAlarm();
            }
        }

        // Push telemetry to Flask server (acting as the physical ESP32)
        postTelemetryToServer();
    }

    async function postTelemetryToServer() {
        const payload = {
            voltage: simState.voltage,
            current: simState.current,
            power: simState.power,
            energy: demoState.energy, 
            cost: demoState.cost,
            relay_status: simState.relay_status,
            overload: simState.overload
        };

        try {
            const response = await fetch('/api/data', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (response.ok) {
                const resData = await response.json();
                // If dashboard requested a relay reset
                if (resData.action === "reset_relay") {
                    resetSimRelay();
                }
            }
        } catch (e) {
            // Server offline: fallback and sync directly into local demoState
            demoState.voltage = simState.voltage;
            demoState.current = simState.current;
            demoState.power = simState.power;
            demoState.relay_status = simState.relay_status;
            demoState.overload = simState.overload;
            
            updateUI(demoState);
        }
    }

    function resetSimRelay() {
        simState.relay_status = true;
        simState.overload = false;
        
        const led = document.getElementById('led');
        const buzzer = document.getElementById('buzzer');
        const relay = document.getElementById('relay');
        
        if (led) led.value = false;
        if (buzzer) buzzer.value = false;
        if (relay) relay.value = true;
        
        defuseAlarm();
    }

    function startSimulationLoop() {
        isSimActive = true;
        resetSimRelay();
        syncSimulationControls();
        simInterval = setInterval(runSimulationStep, 1000);
    }

    function stopSimulationLoop() {
        isSimActive = false;
        if (simInterval) {
            clearInterval(simInterval);
            simInterval = null;
        }
        
        const oled = document.getElementById('sim-oled-overlay');
        if (oled) {
            oled.innerHTML = `
                <div style="font-weight:bold;color:#22d3ee;border-bottom:1px solid rgba(6,182,212,0.3);font-size:7px;">VoltSphere IoT</div>
                <div style="margin-top:2px;font-size:6.5px;color:#94a3b8;">SYSTEM OFFLINE</div>
                <div style="font-size:6px;color:#64748b;">CLICK START TO BOOT</div>
            `;
        }
        
        const led = document.getElementById('led');
        const buzzer = document.getElementById('buzzer');
        const relay = document.getElementById('relay');
        
        if (led) led.value = false;
        if (buzzer) buzzer.value = false;
        if (relay) relay.value = false;
        
        defuseAlarm();
    }

    // Connect slider listeners
    if (simSliderVolt && simSliderCurr) {
        simSliderVolt.addEventListener('input', syncSimulationControls);
        simSliderCurr.addEventListener('input', syncSimulationControls);
    }

    if (btnToggleSim) {
        btnToggleSim.addEventListener('click', () => {
            isSimActive = !isSimActive;
            if (isSimActive) {
                btnToggleSim.innerHTML = '<i class="fa-solid fa-square"></i>';
                btnToggleSim.style.backgroundColor = 'var(--theme-red)';
                btnToggleSim.style.boxShadow = '0 0 15px rgba(239, 68, 68, 0.4)';
                startSimulationLoop();
            } else {
                btnToggleSim.innerHTML = '<i class="fa-solid fa-play"></i>';
                btnToggleSim.style.backgroundColor = 'var(--theme-blue)';
                btnToggleSim.style.boxShadow = '0 0 15px rgba(2, 132, 199, 0.4)';
                stopSimulationLoop();
            }
        });
    }

    // --------------------------------------------------
    // 8. DASHBOARD DATA HANDLING & TELEMETRY UPDATES
    // --------------------------------------------------
    function updateDemoState() {
        if (isSimActive) {
            // If physical simulation is active, let it dictate the demo state
            demoState.voltage = simState.voltage;
            demoState.current = simState.current;
            demoState.power = simState.power;
            demoState.relay_status = simState.relay_status;
            demoState.overload = simState.overload;
            return;
        }

        // Normal fallback noise fluctuations
        demoState.voltage = demoState.base_voltage + (Math.random() * 2 - 1.0);

        if (!demoState.relay_status) {
            demoState.current = 0.0;
            demoState.power = 0.0;
            demoState.power_factor = 1.0;
            return;
        }

        let totalActivePower = 0.0;
        let totalReactivePower = 0.0;

        Object.keys(demoState.appliances).forEach(name => {
            if (demoState.appliances[name]) {
                const load = applianceLoads[name];
                const ripple = (Math.random() * 0.1 - 0.05) * load.power;
                const p_actual = load.power + ripple;
                
                totalActivePower += p_actual;
                if (load.pf < 1.0) {
                    const angle = Math.acos(load.pf);
                    totalReactivePower += p_actual * Math.tan(angle);
                }
            }
        });

        demoState.power = totalActivePower;
        const apparent = Math.sqrt(totalActivePower ** 2 + totalReactivePower ** 2);
        
        if (apparent > 0) {
            demoState.power_factor = totalActivePower / apparent;
            demoState.current = apparent / demoState.voltage;
        } else {
            demoState.power_factor = 1.0;
            demoState.current = 0.0;
        }

        // Safety Overload Trip
        if (demoState.power > demoState.overload_threshold) {
            demoState.relay_status = false;
            demoState.overload = true;
            demoState.power = 0.0;
            demoState.current = 0.0;
            demoState.power_factor = 1.0;
            ["Air Conditioner", "Microwave", "EV Charger"].forEach(name => {
                demoState.appliances[name] = false;
            });
        } else {
            const deltaKWh = (demoState.power / 1000) * (1 / 3600);
            demoState.energy += deltaKWh;
            demoState.cost = demoState.energy * 0.15;
        }
    }

    function logDemoTelemetry() {
        const timestamp = new Date().toLocaleString();
        demoLogs.push({
            Timestamp: timestamp,
            "Voltage (V)": demoState.voltage.toFixed(1),
            "Current (A)": demoState.current.toFixed(2),
            "Power (W)": demoState.power.toFixed(1),
            "Energy (kWh)": demoState.energy.toFixed(4),
            "Cost ($)": demoState.cost.toFixed(4),
            "Relay Status": demoState.relay_status ? "ON" : "OFF",
            "Overload Alert": demoState.overload ? "ALERT" : "NORMAL"
        });

        if (demoLogs.length > 15) {
            demoLogs.shift();
        }
        fetchLogs();
    }

    function updateUI(data) {
        metricVoltage.textContent = data.voltage.toFixed(1);
        metricCurrent.textContent = data.current.toFixed(2);
        metricPower.textContent = data.power.toFixed(1);
        metricEnergy.textContent = data.energy.toFixed(4);
        metricCost.textContent = data.cost.toFixed(2);
        metricPfSubtext.textContent = `Power Factor: ${data.power_factor.toFixed(2)}`;

        // Sync Relay UI Status indicators
        if (data.relay_status) {
            relayIndicator.innerHTML = '<i class="fa-solid fa-circle-check"></i> CLOSED (ON)';
            relayIndicator.className = 'status-value active-state';
            overloadBanner.classList.add('hidden');
            defuseAlarm();
        } else {
            relayIndicator.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> TRIPPED (OFF)';
            relayIndicator.className = 'status-value tripped-state';
            overloadBanner.classList.remove('hidden');
            
            if (data.overload) {
                startAlarm();
            }
        }

        // Sync Load State visual styling
        const threshold = data.overload_threshold;
        if (!data.relay_status) {
            loadState.textContent = 'TRIPPED';
            loadState.className = 'status-value tripped-state';
        } else if (data.power > threshold * 0.85) {
            loadState.textContent = 'HEAVY LOAD';
            loadState.className = 'status-value overload-load';
        } else {
            loadState.textContent = 'NORMAL';
            loadState.className = 'status-value normal-load';
        }

        // Sync appliance switches
        Object.keys(applianceSwitches).forEach(name => {
            const sw = applianceSwitches[name];
            if (!sw) return;
            const item = sw.closest('.appliance-item');
            const state = data.appliances?.[name] || false;
            
            sw.checked = state;
            if (state) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        sliders.threshold.label.textContent = `${data.overload_threshold} W`;
        sliders.voltage.label.textContent = `${data.base_voltage} V`;

        updateChart(data.power);
    }

    async function fetchDashboardData() {
        if (isDemoMode) {
            updateDemoState();
            updateUI(demoState);
            return;
        }

        try {
            const response = await fetch('/api/data');
            if (!response.ok) throw new Error("Server offline");
            const data = await response.json();
            
            // If the simulation is active, sync the simulation state from backend
            if (isSimActive) {
                simState.relay_status = data.relay_status;
                simState.overload = data.overload;
            }

            updateUI(data);
        } catch (error) {
            console.warn("Server offline. Falling back to Demo Mode.");
            isDemoMode = true;
            
            const liveBadge = document.querySelector('.status-badge');
            if (liveBadge) {
                liveBadge.innerHTML = '<span class="pulse-dot green" style="background-color: #f59e0b; box-shadow: 0 0 8px #f59e0b;"></span> Demo Simulation';
            }
            
            logDemoTelemetry();
            setInterval(logDemoTelemetry, 5000);
            
            updateDemoState();
            updateUI(demoState);
        }
    }

    async function fetchLogs() {
        if (isDemoMode) {
            if (demoLogs.length === 0) {
                logsTbody.innerHTML = `<tr><td colspan="8" class="loading-cell">No local logs recorded yet. Toggling appliances gathers log rows.</td></tr>`;
                return;
            }

            logsTbody.innerHTML = [...demoLogs].reverse().map(log => {
                const relayClass = log["Relay Status"] === "ON" ? "status-on" : "status-off";
                const alertClass = log["Overload Alert"] === "ALERT" ? "alert-tripped" : "alert-normal";
                return `
                    <tr>
                        <td>${log.Timestamp}</td>
                        <td>${parseFloat(log["Voltage (V)"]).toFixed(1)} V</td>
                        <td>${parseFloat(log["Current (A)"]).toFixed(2)} A</td>
                        <td><b>${parseFloat(log["Power (W)"]).toFixed(1)} W</b></td>
                        <td>${parseFloat(log["Energy (kWh)"]).toFixed(4)} kWh</td>
                        <td>$${parseFloat(log["Cost ($)"]).toFixed(2)}</td>
                        <td class="${relayClass}">${log["Relay Status"]}</td>
                        <td><span class="${alertClass}">${log["Overload Alert"]}</span></td>
                    </tr>
                `;
            }).join('');
            return;
        }

        try {
            const response = await fetch('/api/logs');
            if (!response.ok) throw new Error("Logs fetch failed");
            const logs = await response.json();
            
            if (logs.length === 0) {
                logsTbody.innerHTML = `<tr><td colspan="8" class="loading-cell">No logs recorded yet. Toggles appliances to accumulate telemetry logs.</td></tr>`;
                return;
            }

            logsTbody.innerHTML = logs.reverse().map(log => {
                const relayClass = log["Relay Status"] === "ON" ? "status-on" : "status-off";
                const alertClass = log["Overload Alert"] === "ALERT" ? "alert-tripped" : "alert-normal";
                
                return `
                    <tr>
                        <td>${log.Timestamp}</td>
                        <td>${parseFloat(log["Voltage (V)"]).toFixed(1)} V</td>
                        <td>${parseFloat(log["Current (A)"]).toFixed(2)} A</td>
                        <td><b>${parseFloat(log["Power (W)"]).toFixed(1)} W</b></td>
                        <td>${parseFloat(log["Energy (kWh)"]).toFixed(4)} kWh</td>
                        <td>$${parseFloat(log["Cost ($)"]).toFixed(2)}</td>
                        <td class="${relayClass}">${log["Relay Status"]}</td>
                        <td><span class="${alertClass}">${log["Overload Alert"]}</span></td>
                    </tr>
                `;
            }).join('');
        } catch (e) {
            console.error("Error drawing log tables:", e);
        }
    }

    // --------------------------------------------------
    // 9. EVENT HANDLERS & INITIALIZATION
    // --------------------------------------------------
    Object.keys(applianceSwitches).forEach(name => {
        const sw = applianceSwitches[name];
        if (!sw) return;
        sw.addEventListener('change', async (e) => {
            const state = e.target.checked;
            const item = e.target.closest('.appliance-item');
            
            if (state) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }

            if (isDemoMode) {
                demoState.appliances[name] = state;
                updateDemoState();
                updateUI(demoState);
                return;
            }

            try {
                const response = await fetch('/api/control', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ appliance: name, state: state })
                });
                
                if (!response.ok) throw new Error("Toggling state failed");
                const resData = await response.json();
                metricPower.textContent = resData.state.power.toFixed(1);
                updateChart(resData.state.power);
            } catch (err) {
                console.error(err);
                e.target.checked = !state;
                item.classList.toggle('active');
            }
        });
    });

    sliders.voltage.input.addEventListener('input', (e) => {
        const val = e.target.value;
        sliders.voltage.label.textContent = `${val} V`;
        if (isDemoMode) {
            demoState.base_voltage = parseFloat(val);
            updateDemoState();
            updateUI(demoState);
        }
    });

    sliders.voltage.input.addEventListener('change', async (e) => {
        if (isDemoMode) return;
        const val = e.target.value;
        try {
            await fetch('/api/control', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ base_voltage: parseFloat(val) })
            });
        } catch (err) {
            console.error("Failed base voltage sync:", err);
        }
    });

    sliders.threshold.input.addEventListener('input', (e) => {
        const val = e.target.value;
        sliders.threshold.label.textContent = `${val} W`;
        if (isDemoMode) {
            demoState.overload_threshold = parseFloat(val);
            updateDemoState();
            updateUI(demoState);
        }
    });

    sliders.threshold.input.addEventListener('change', async (e) => {
        if (isDemoMode) return;
        const val = e.target.value;
        try {
            await fetch('/api/control', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ overload_threshold: parseFloat(val) })
            });
        } catch (err) {
            console.error("Failed threshold sync:", err);
        }
    });

    btnResetRelay.addEventListener('click', async () => {
        if (isSimActive) {
            resetSimRelay();
        }

        if (isDemoMode) {
            demoState.relay_status = true;
            demoState.overload = false;
            updateDemoState();
            updateUI(demoState);
            return;
        }

        try {
            const response = await fetch('/api/reset', { method: 'POST' });
            if (response.ok) {
                overloadBanner.classList.add('hidden');
                defuseAlarm();
                fetchDashboardData();
            }
        } catch (err) {
            console.error("Failed resetting relay state:", err);
        }
    });

    function generateClientSideInvoice() {
        const printWindow = window.open('', '_blank');
        let avgV = demoState.voltage;
        let peakW = demoState.power;
        let totalKWh = demoState.energy;
        let totalCost = demoState.cost;

        if (demoLogs.length > 0) {
            const voltages = demoLogs.map(l => parseFloat(l["Voltage (V)"]));
            const powers = demoLogs.map(l => parseFloat(l["Power (W)"]));
            avgV = (voltages.reduce((a,b)=>a+b, 0) / voltages.length);
            peakW = Math.max(...powers);
        }

        const logRowsHTML = [...demoLogs].reverse().map(l => `
            <tr>
                <td>${l.Timestamp}</td>
                <td>${l["Voltage (V)"]} V</td>
                <td>${l["Current (A)"]} A</td>
                <td><b>${l["Power (W)"]} W</b></td>
                <td>${l["Energy (kWh)"]} kWh</td>
                <td>$${parseFloat(l["Cost ($)"]).toFixed(2)}</td>
                <td style="color: ${l["Relay Status"]==='ON'?'#10b981':'#ef4444'}">${l["Relay Status"]}</td>
            </tr>
        `).join('');

        printWindow.document.write(`
            <html>
            <head>
                <title>Energy Consumption Invoice Report</title>
                <style>
                    body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; padding: 40px; color: #0f172a; }
                    .header { border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px; }
                    .title { font-size: 24px; font-weight: bold; margin: 0; color: #0f172a; }
                    .subtitle { font-size: 11px; color: #64748b; margin: 5px 0 0 0; }
                    .kpi-row { display: flex; gap: 20px; margin-bottom: 30px; }
                    .kpi-card { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; }
                    .kpi-label { font-size: 11px; color: #64748b; font-weight: bold; text-transform: uppercase; margin-bottom: 5px; }
                    .kpi-value { font-size: 18px; font-weight: bold; }
                    table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
                    th { background-color: #0f172a; color: #ffffff; text-align: left; padding: 8px; }
                    td { border-bottom: 1px solid #cbd5e1; padding: 8px; }
                    tr:nth-child(even) { background-color: #f8fafc; }
                    .print-btn { background: #0284c7; color: white; border: none; padding: 10px 20px; border-radius: 6px; font-weight: bold; cursor: pointer; display: block; margin: 20px 0; }
                    @media print { .print-btn { display: none; } }
                </style>
            </head>
            <body>
                <div class="header">
                    <h1 class="title">Smart Home Energy Consumption Report</h1>
                    <p class="subtitle">Generated on: ${new Date().toLocaleString()} | Demo Simulation Mode Invoice</p>
                </div>
                <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
                <div class="kpi-row">
                    <div class="kpi-card">
                        <div class="kpi-label">Average Voltage</div>
                        <div class="kpi-value">${avgV.toFixed(1)} V</div>
                    </div>
                    <div class="kpi-card">
                        <div class="kpi-label">Peak Power Demand</div>
                        <div class="kpi-value">${peakW.toFixed(1)} W</div>
                    </div>
                    <div class="kpi-card">
                        <div class="kpi-label">Total Energy Used</div>
                        <div class="kpi-value">${totalKWh.toFixed(4)} kWh</div>
                    </div>
                    <div class="kpi-card">
                        <div class="kpi-label">Estimated Bill</div>
                        <div class="kpi-value">$${totalCost.toFixed(2)}</div>
                    </div>
                </div>
                <h3>Detailed Log Entries</h3>
                <table>
                    <thead>
                        <tr>
                            <th>Timestamp</th>
                            <th>Voltage</th>
                            <th>Current</th>
                            <th>Power</th>
                            <th>Energy Used</th>
                            <th>Estimated Cost</th>
                            <th>Relay Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${logRowsHTML || '<tr><td colspan="7" style="text-align: center; padding: 20px;">No telemetry logs recorded in this session.</td></tr>'}
                    </tbody>
                </table>
            </body>
            </html>
        `);
        printWindow.document.close();
    }

    const reportBtn = document.querySelector('a[href="/api/report"]');
    if (reportBtn) {
        reportBtn.addEventListener('click', (e) => {
            if (isDemoMode) {
                e.preventDefault();
                generateClientSideInvoice();
            }
        });
    }

    // Initialize systems
    initializeChart();
    renderCircuit();
    
    // Core telemetry polling loop
    fetchDashboardData();
    setInterval(fetchDashboardData, 1000);

    // Logging polling loop
    fetchLogs();
    setInterval(fetchLogs, 5000);
});
