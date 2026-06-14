# VoltSphere: Smart Home Energy Monitoring System (IoT)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![IoT-ESP32](https://img.shields.io/badge/IoT-ESP32-blue.svg)](https://www.espressif.com/en/products/socs/esp32)
[![Python-Flask](https://img.shields.io/badge/Backend-Python--Flask-green.svg)](https://flask.palletsprojects.com/)
[![WebAssembly-Simulator](https://img.shields.io/badge/Simulator-Wokwi--Elements-cyan.svg)](https://github.com/wokwi/wokwi-elements)

VoltSphere is a production-grade full-stack **Smart Home Energy Monitoring System** designed for Internet of Things (IoT) applications. This repository contains the complete firmware, web interface, background simulators, and visual hardware schematics required to deploy a fully functional monitoring setup. 

The system measures AC mains voltage and current, computes true RMS metrics, active power, apparent power, power factor, cumulative energy consumption (kWh), and utilities billing. It implements an active safety loop to trip a relay during overload conditions, complete with an audible browser warning and indicators.

VoltSphere supports **two operational modes**:
1. **Physical Hardware Mode**: Linked directly with an ESP32 microcontroller, current (ACS712) and voltage (ZMPT101B) sensors, and a relay module.
2. **Interactive In-Browser Simulation**: A client-side visual hardware schematic rendered locally using Wokwi elements, combined with a dynamic virtual appliance simulator.

---

## 🚀 Key Features

*   **Real-Time Telemetry**: Captures and processes Mains Voltage (V), Load Current (A), Active Power (W), Power Factor, Energy (kWh), and Estimated Cost ($).
*   **Visual Hardware Simulator (In-Browser)**: Displays the physical wiring diagram using visual `@wokwi/elements` Web Components connected by dynamically generated SVG wire paths. Offers interactive sliders to inject current and voltage noise to test the safety loop.
*   **Virtual Appliance Simulator**: Simulates different household appliance loads (Air Conditioner, Refrigerator, EV Home Charger) to analyze total demand.
*   **Glassmorphic Dark Dashboard**: Features dynamic KPI counters, live rolling charts (Chart.js), and clean visual feedback for status readouts.
*   **Safety Overload Loop**: Automatically trips a virtual or physical relay when load power exceeds the configured threshold. Activates an auditory warning alarm in the browser using the **Web Audio API**.
*   **CSV Telemetry Logging**: Automatically records electrical measurements to a local CSV database every 5 seconds.
*   **PDF Invoice Generator**: Compiles and exports billing invoices containing averages, peaks, and historical data logs using ReportLab.

---

## 🛠️ System Architecture

```mermaid
graph TD
    subgraph Edge_Hardware [Edge Hardware Layer]
        S1[ACS712 Current Sensor]
        S2[ZMPT101B Voltage Sensor]
        ESP[ESP32 Microcontroller]
        OLED[SSD1306 OLED Display]
        RLY[5V Safety Relay]
        BUZ[Active Buzzer & LED]
        
        S1 & S2 -->|Analog Signals| ESP
        ESP -->|I2C SDA/SCL| OLED
        ESP -->|GPIO 25 Control| RLY
        ESP -->|Digital Alerts| BUZ
    end

    subgraph Simulation_Engine [In-Browser Simulation]
        WOKWI[Wokwi Elements Schematic Canvas]
        SIM[script.js simulation loop]
        WOKWI <-->|Updates Dials & Values| SIM
    end

    subgraph Server_Backend [Flask Python Backend]
        SRV[server.py]
        CSV[(energy_logs.csv)]
        PDF[ReportLab PDF Builder]
        
        SRV -->|Writes to| CSV
        SRV -->|Compiles| PDF
    end

    subgraph Dashboard_GUI [Responsive Web GUI]
        HTML[index.html]
        CSS[styles.css]
        JS[script.js & Chart.js]
    end

    %% Telemetry Paths
    ESP -->|JSON POST Telemetry| SRV
    SIM -->|JSON POST Telemetry| SRV
    SRV -->|JSON API Responses| JS
    JS -->|User Action REST Control| SRV
    SRV -->|Relay Control Command| ESP
```

---

## 📦 Directory Structure

```text
Smart-Home-Energy-Monitoring-System/
├── arduino_code/
│   └── smart_home_energy_monitor.ino      # ESP32 C++ firmware sketch
├── python_simulation/
│   └── sim_engine.py                      # Virtual Smart Home Appliance load engine
├── dashboard/
│   ├── static/                            # Web Application Frontend
│   │   ├── index.html                     # HTML layout structure
│   │   ├── styles.css                     # Responsive glassmorphic styles
│   │   └── script.js                      # UI events, rolling charts, Wokwi rendering loop
│   └── server.py                          # Flask web server, API endpoints, CSV & PDF logger
├── docs/
│   ├── sensor_explanation.md              # Electrical equations and calibration math
│   └── interview_preparation.md           # 10 placement-ready questions & answers
├── circuit_diagram/
│   └── README.md                          # Pin configurations and physical wiring guides
├── data/
│   └── energy_logs.csv                    # Automatically generated CSV database
├── outputs/
│   └── energy_consumption_report.pdf      # Exported billing PDF report files
├── requirements.txt                       # Python dependencies
└── main.py                                # Launcher orchestrator script
```

---

## ⚡ Setup & Execution (Virtual Simulator Mode)

### Step 1: Install Dependencies
Open a terminal in the root of the project directory and run:
```bash
pip install -r requirements.txt
```

### Step 2: Start the System
Run the orchestrator script:
```bash
python main.py
```
This script will check your libraries, set up folders, start the Flask web server, and automatically launch the dashboard in your default browser at **`http://127.0.0.1:5000`**.

### Step 3: Interacting with the Simulator
*   **Virtual Appliances**: Toggle loads (like Refrigerator or EV Charger) on the simulator card to watch real-time power metrics adjust.
*   **Live Circuit Preview**: Click the **"Live Circuit Preview"** button at the top to smoothly scroll down to the interactive Wokwi-based schematic.
*   **Adjust Knobs**: Rotate the potentiometers on the board or adjust the sliders in the side panel to dynamically change voltage inputs and current draw.
*   **Relay Trip Test**: Dial the load current up until the active power exceeds the overload cutoff threshold (adjustable on the card). The safety relay will trip, cutting simulated power to 0W and triggering flashing warnings and buzzer beeps.
*   **Reset**: Click **"Reset Relay"** on the dashboard warning banner or the simulator to restore power.

---

## 🔌 Hardware Setup (Physical ESP32 Mode)

If you are assembling physical hardware, wire the components according to this mapping:

| Component | Pin Label | ESP32 GPIO Pin | Description | Volt Level |
| :--- | :--- | :--- | :--- | :--- |
| **ACS712 Current Sensor** | OUT | GPIO 34 (Analog) | Analog Current signal (via voltage divider) | 3.3V max |
| **ZMPT101B Voltage Sensor**| OUT | GPIO 35 (Analog) | Analog Voltage signal (via voltage divider) | 3.3V max |
| **Relay Module** | IN | GPIO 25 (Digital) | Relay control signal (HIGH=ON, LOW=OFF) | 3.3V |
| **SSD1306 OLED Display** | SDA / SCL | GPIO 21 / GPIO 22 | I2C Serial Data / Clock lines | 3.3V |
| **Active Alert Buzzer** | (+) | GPIO 27 (Digital) | Trigger buzzer on alert (HIGH = Buzz) | 3.3V |
| **Warning Indicator LED** | Anode (+) | GPIO 26 (Digital) | Overload Red LED indicator (via 220Ω resistor)| 3.3V |

> [!WARNING]
> The ACS712 and ZMPT101B operate on 5V VCC, but the ESP32 ADC pins are only 3.3V tolerant. Implement a resistor voltage divider (e.g., $10\text{ k}\Omega$ and $20\text{ k}\Omega$ resistors) on the sensor analog output pin before feeding it into the ESP32 to prevent hardware damage.

### Uploading firmware:
1. Open [smart_home_energy_monitor.ino](file:///c:/Users/PC/Downloads/project4/Internet%20of%20Things%20-%20Smart%20Home%20Energy%20Monitoring%20System/arduino_code/smart_home_energy_monitor.ino) in the Arduino IDE.
2. Configure your Wi-Fi SSID and Password. Update the `serverUrl` to match your computer's IP address (e.g., `http://192.168.1.100:5000/api/data`).
3. Compile and upload to the ESP32.
4. Telemetry from the physical board will stream to the Flask backend and automatically update the dashboard.

---

## 📜 Future Enhancements

*   **Secure Telemetry**: Implement TLS/HTTPS certificates and device credentials for MQTT connection.
*   **Database Migration**: Swap out CSV logging for a timeseries database like **InfluxDB** or **TimescaleDB**.
*   **AI Forecasting**: Integrate machine learning models (e.g., `scikit-learn` in Python) to forecast future energy consumption patterns based on historical logs.
