# Technical Interview Preparation Guide

This sheet provides structured answers to the most common technical questions asked during academic viva-voce examinations, IoT engineering assessments, and placement interviews regarding the **Smart Home Energy Monitoring System**.

---

### Q1: Can you explain your project in detail? (Elevator Pitch)
**Answer:**  
"I designed and implemented a **Smart Home Energy Monitoring System** that measures AC mains voltage and current in real time to calculate active power, apparent power, power factor, energy consumption (kWh), and utility costs. 

The architecture consists of three layers:
1. **Edge Hardware**: An ESP32 microcontroller interfaces with a ZMPT101B voltage transformer and an ACS712 Hall-effect current sensor. It samples waveforms at high speeds ($50\text{Hz}/60\text{Hz}$), computes Root Mean Square (RMS) values, displays them on a local OLED, and implements an active overload protection loop using a 5V relay.
2. **Telemetry**: Telemetry data is pushed to a cloud-capable Flask backend server using JSON HTTP POST payloads.
3. **User Interface**: A responsive web dashboard displays live gauges, real-time demand line graphs via Chart.js, and logs data in a local CSV database. It also includes an appliance simulation module to test threshold alerts and a PDF report generator for invoice printing. This project acts as a complete, secure prototype for automated home energy auditing."

---

### Q2: What is the difference between Active (Real) Power, Reactive Power, and Apparent Power?
**Answer:**  
- **Active Power ($P$)**: Measured in **Watts (W)**, this is the actual work-producing power consumed by the load (e.g. heating a room or spinning a motor). It is the average of instantaneous voltage and current values multiplied together ($P = V_{rms} \times I_{rms} \times \cos(\theta)$).
- **Reactive Power ($Q$)**: Measured in **Volt-Amperes Reactive (VAR)**, this is the power stored and returned by inductive (motors, compressors) or capacitive elements. It performs no net work but is required to sustain magnetic fields.
- **Apparent Power ($S$)**: Measured in **Volt-Amperes (VA)**, this is the product of RMS voltage and RMS current ($S = V_{rms} \times I_{rms}$). It represents the total demand the power grid must supply.

---

### Q3: Why is it critical to sample current and voltage waveforms at high speeds rather than reading simple analog averages?
**Answer:**  
"In AC systems, current and voltage fluctuate rapidly as sine waves (50 or 60 cycles per second). If we simply read standard DC analog averages, they would average out to zero over a full cycle due to the symmetrical positive and negative halves of the wave. 

To resolve this:
- We sample the waveforms at high rates (e.g., $1000\text{ Hz}$) to capture the instantaneous shape of the wave.
- We apply the **Root Mean Square (RMS)** mathematical integration.
- Instantaneous power ($p = v \times i$) is computed for each discrete point.
- This accounts for non-linear loads (like modern computers and LED drivers) that introduce harmonic distortions, ensuring high calculation accuracy that simple averaging cannot achieve."

---

### Q4: How did you calibrate the ACS712 current sensor on the ESP32?
**Answer:**  
"Calibration consists of two phases:
1. **Zero-Offset Calibration**: In a zero-load state ($I = 0\text{A}$), the sensor outputs $2.5\text{V}$ (which becomes $1.65\text{V}$ at the ESP32 ADC pin after voltage division). We read this value (ideally $2048$ on the 12-bit ADC) and store it as our baseline offset.
2. **Sensitivity Mapping**: Sensitivity defines the slope of the conversion line. For the ACS712-05B model, sensitivity is $185\text{ mV/A}$.
We map the raw analog input using:
$$I_{instantaneous} = \frac{(ADC_{sample} - ADC_{offset}) \times \frac{3.3\text{V}}{4095}}{\text{Sensitivity}}$$
We then verify current outputs using a calibrated digital multimeter connected in series with a known resistive load."

---

### Q5: How does the overload safety relay mechanism work?
**Answer:**  
"The ESP32 continuously compares the computed real-time power (W) against a user-configurable limit (e.g., $2200\text{W}$). 
- If the active power draw exceeds this limit, the ESP32 immediately pulls the relay GPIO pin low (opening the circuit) to cut power to the load, triggers an audible warning using the active buzzer, and lights up a warning LED.
- It changes the local OLED status to 'OVERLOAD' and flags the telemetry payload sent to the server.
- The circuit remains disconnected until a manual reset command is issued via the dashboard interface or a physical button push, ensuring safety."

---

### Q6: How is the virtual simulation implemented without physical hardware?
**Answer:**  
"The simulation is written in Python (`python_simulation/sim_engine.py`) and integrated with the Flask server.
- It models individual appliance profiles (Refrigerator, AC, Microwave, TV, Charger, Lights) with specific power ratings and power factor coefficients.
- When an appliance is toggled ON, the simulator sums the active and reactive powers, adds a random noise ripple ($5\%$) to mimic fluctuating loads, and calculates the resulting RMS current and power.
- The Flask server runs this simulation loop in a background thread, logging to the CSV and sending updates to the dashboard via JSON."

---

### Q7: Why is a voltage divider required when wiring the sensors to the ESP32?
**Answer:**  
"The ACS712 and ZMPT101B sensors operate on a $5\text{V}$ supply and output analog signals in the range of $0\text{-}5\text{V}$. The ESP32 microchip operates at a logic level of $3.3\text{V}$ and its ADC pins can only handle a maximum voltage of $3.3\text{V}$. 

To protect the ESP32 ADC pin, we use a voltage divider consisting of two resistors:
- A $10\text{ k}\Omega$ resistor connected between the sensor output and the ESP32 input pin.
- A $20\text{ k}\Omega$ resistor connected between the ESP32 input pin and GND.
This drops the voltage by a ratio of $\frac{20}{10 + 20} = \frac{2}{3} \approx 0.667$. The $5\text{V}$ peak output is scaled to a safe $3.33\text{V}$ maximum."

---

### Q8: What are the security vulnerabilities of this setup, and how would you fix them?
**Answer:**  
"In its current prototype state, communication is unencrypted HTTP, and there is no authentication.
To make this product commercial-grade:
1. **Transport Encryption**: Migrate from HTTP/WS to HTTPS and WSS (secure WebSockets) using TLS certificates.
2. **Device Authentication**: Implement MQTT with Client ID authentication, username/password pairs, or hardware-based SSL/TLS certificates (X.509) stored on a secure element on the ESP32.
3. **API Authorization**: Use OAuth2 or JWT bearer tokens to authenticate dashboard control actions (like relay resets) to ensure only authorized users can toggle home power."

---

### Q9: How would you scale this system to support an entire apartment complex?
**Answer:**  
"To scale to multiple apartments:
1. **Protocol Shift**: Replace HTTP polling with **MQTT** (Message Queuing Telemetry Transport). A central broker like Mosquitto or AWS IoT Core handles publish/subscribe channels (e.g., `apartments/unit_101/telemetry`) which scales efficiently to thousands of devices with minimal network overhead.
2. **Database Integration**: Replace local CSV files with a timeseries database like **InfluxDB** or **TimescaleDB**, which is optimized for fast reads and writes of timestamped telemetry data.
3. **Dashboard Multi-tenancy**: Build a structured authentication layer where tenants can only view their own dashboard, while property managers access a master dashboard showing building-wide aggregate loads and overload alerts."

---

### Q10: What is power factor correction (PFC) and why does it matter?
**Answer:**  
"Power factor ($PF$) is the ratio of real power to apparent power. Inductive loads like ACs and motors cause the current waveform to lag behind the voltage waveform, resulting in a low power factor (e.g., $0.75$). 
This causes higher current draw for the same active work, putting extra stress on lines and leading to penalties from utility providers. 

**Power Factor Correction** resolves this by adding capacitor banks in parallel to inductive loads. Capacitors draw a leading current, canceling out the inductive lagging current, bringing the power factor closer to $1.0$, minimizing line losses, and lowering utility bills."
