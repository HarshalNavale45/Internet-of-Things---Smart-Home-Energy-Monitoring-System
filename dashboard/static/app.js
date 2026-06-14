/**
 * @file app.js
 * @brief VoltSphere Frontend Dashboard Logic
 * 
 * Handles real-time API polling, Chart.js updates, interactive controls,
 * Web Audio API synthesized warning alerts, and dynamically renders CSV log data.
 * Includes a seamless Client-Side Demo Fallback when the Python server is offline.
 */

document.addEventListener('DOMContentLoaded', () => {
    // --------------------------------------------------
    // GLOBAL VARIABLE INITIALIZATIONS
    // --------------------------------------------------
    let chart = null;
    const chartMaxPoints = 25;
    let audioCtx = null;
    let alarmInterval = null;
    
    // Demo Mode Simulation State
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

    // UI Element Selections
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

    // Controls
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

    // --------------------------------------------------
    // WEB AUDIO API BUZZER ALARM SYNTHESIS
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
            osc.frequency.setValueAtTime(880, audioCtx.currentTime); // High pitch beep
            
            // Beep duration envelope
            gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);

            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start();
            osc.stop(audioCtx.currentTime + 0.18);
        } catch (e) {
            console.warn("Web Audio API not supported/blocked by browser policy:", e);
        }
    }

    function startAlarm() {
        if (!alarmInterval) {
            playAlarmSound();
            alarmInterval = setInterval(playAlarmSound, 600);
        }
    }

    defuseAlarm(); // Ensure silent initially
    function defuseAlarm() {
        if (alarmInterval) {
            clearInterval(alarmInterval);
            alarmInterval = null;
        }
    }

    // --------------------------------------------------
    // CHART.JS SETUP
    // --------------------------------------------------
    function initializeChart() {
        const ctx = document.getElementById('powerChart').getContext('2d');
        
        // Create premium linear gradient under line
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

        // Cap chart data to max points
        if (chart.data.labels.length > chartMaxPoints) {
            chart.data.labels.shift();
            chart.data.datasets[0].data.shift();
        }

        chart.update('none'); // Update without full redraw animation for performance
    }

    // --------------------------------------------------
    // CLIENT SIDE SIMULATION (DEMO MODE FALLBACK)
    // --------------------------------------------------
    function updateDemoState() {
        // Voltage noise fluctuations
        demoState.voltage = demoState.base_voltage + (Math.random() * 2 - 1.0);

        if (!demoState.relay_status) {
            demoState.current = 0.0;
            demoState.power = 0.0;
            demoState.power_factor = 1.0;
            return;
        }

        let totalActivePower = 0.0;
        let totalReactivePower = 0.0;

        // Sum loads of ON appliances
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

        // Safety Limit Trip
        if (demoState.power > demoState.overload_threshold) {
            demoState.relay_status = false;
            demoState.overload = true;
            demoState.power = 0.0;
            demoState.current = 0.0;
            demoState.power_factor = 1.0;
            // Trip off heavy loads
            ["Air Conditioner", "Microwave", "EV Charger"].forEach(name => {
                demoState.appliances[name] = false;
            });
        } else {
            // Accumulate energy (simulating 1 second step)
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
        // 1. Update Core KPI cards
        metricVoltage.textContent = data.voltage.toFixed(1);
        metricCurrent.textContent = data.current.toFixed(2);
        metricPower.textContent = data.power.toFixed(1);
        metricEnergy.textContent = data.energy.toFixed(4);
        metricCost.textContent = data.cost.toFixed(2);
        metricPfSubtext.textContent = `Power Factor: ${data.power_factor.toFixed(2)}`;

        // 2. Update Safety Relay Status Visuals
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

        // 3. Update Load State indicator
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

        // 4. Align Appliance Toggles based on simulator states
        Object.keys(applianceSwitches).forEach(name => {
            const sw = applianceSwitches[name];
            const item = sw.closest('.appliance-item');
            const state = data.appliances[name];
            
            sw.checked = state;
            if (state) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        // 5. Align threshold slider labels
        sliders.threshold.label.textContent = `${data.overload_threshold} W`;
        sliders.voltage.label.textContent = `${data.base_voltage} V`;

        // 6. Update Chart Data
        updateChart(data.power);
    }

    // --------------------------------------------------
    // CORE SYSTEM DATA REFRESH (API POLLING)
    // --------------------------------------------------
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
            updateUI(data);
        } catch (error) {
            console.warn("Backend server offline. Automatically running browser demo simulation mode.");
            isDemoMode = true;
            
            // Log notice on live badge UI
            const liveBadge = document.querySelector('.status-badge');
            if (liveBadge) {
                liveBadge.innerHTML = '<span class="pulse-dot green" style="background-color: #f59e0b; box-shadow: 0 0 8px #f59e0b;"></span> Demo Simulation';
            }
            
            // Start local logging loop since server logging is disabled
            logDemoTelemetry();
            setInterval(logDemoTelemetry, 5000);
            
            updateDemoState();
            updateUI(demoState);
        }
    }

    // --------------------------------------------------
    // HISTORICAL CSV LOG TABLE REFRESH
    // --------------------------------------------------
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

            // Write HTML table rows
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
    // CONTROLS & INTERACTIVE LISTENERS
    // --------------------------------------------------

    // Setup Appliance switch listeners
    Object.keys(applianceSwitches).forEach(name => {
        applianceSwitches[name].addEventListener('change', async (e) => {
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
                
                // Instantly sync visual outputs
                metricPower.textContent = resData.state.power.toFixed(1);
                updateChart(resData.state.power);
                
            } catch (err) {
                console.error(err);
                // Revert toggle state on failure
                e.target.checked = !state;
                item.classList.toggle('active');
            }
        });
    });

    // Base Voltage Slider Input Change Listener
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

    // Overload Threshold Slider Input Change Listener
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

    // Safety Relay Manual Reset Trigger
    btnResetRelay.addEventListener('click', async () => {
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

    // --------------------------------------------------
    // CLIENT SIDE PRINT REPORT GENERATOR (DEMO MODE)
    // --------------------------------------------------
    function generateClientSideInvoice() {
        const printWindow = window.open('', '_blank');
        
        // Compute stats from demo logs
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

    // Intercept PDF reports button click when offline
    const reportBtn = document.querySelector('a[href="/api/report"]');
    if (reportBtn) {
        reportBtn.addEventListener('click', (e) => {
            if (isDemoMode) {
                e.preventDefault();
                generateClientSideInvoice();
            }
        });
    }

    // Initialize Viewports
    initializeChart();
    
    // Telemetry updating: poll metrics every 1 second
    fetchDashboardData();
    setInterval(fetchDashboardData, 1000);

    // Logging updates: poll tables every 5 seconds
    fetchLogs();
    setInterval(fetchLogs, 5000);
});

