# Sensor Explanation & Electrical Calculations

This document details the working principles, mathematics, and algorithms used to acquire voltage and current measurements in the **Smart Home Energy Monitoring System**.

---

## 1. ACS712 Current Sensor (Hall Effect)

### 1.1 Working Principle
The ACS712 current sensor is based on the **Hall Effect** principle. 
1. The AC current flows through the internal copper conduction path (`IP+` and `IP-` terminals).
2. This current flows close to an integrated Hall-effect sensor IC.
3. The moving charges in the current generate a magnetic field.
4. The Hall-effect sensor detects this magnetic field and generates an output voltage (`Vout`) that is linearly proportional to the input current.

### 1.2 Mathematical Model
The output voltage of the sensor is defined by:
$$V_{out} = \frac{V_{cc}}{2} + (I \times \text{Sensitivity})$$

Where:
- $V_{cc}$ is the supply voltage ($5\text{V}$).
- $I$ is the current passing through the terminals in Amperes.
- $\text{Sensitivity}$ is the sensor scaling factor depending on the model:
  - **ACS712-05B**: $185\text{ mV/A}$ (Ideal for low loads up to $5\text{A}$)
  - **ACS712-20A**: $100\text{ mV/A}$ (Up to $20\text{A}$)
  - **ACS712-30A**: $66\text{ mV/A}$ (Up to $30\text{A}$)

### 1.3 ESP32 Analog Conversion
When reading with the ESP32 ADC:
- ESP32 ADC converts input voltage ($0\text{ to }3.3\text{V}$) to a digital value ($0\text{ to }4095$).
- Since the sensor operates at $5\text{V}$, a resistor divider scales the output down by $0.66$ ($3.3\text{V} / 5\text{V}$).
- The nominal zero-current voltage ($I = 0\text{A}$) at the sensor pin is $2.5\text{V}$. After the resistor divider, this is $1.65\text{V}$, which translates to an ADC value of exactly **$2048$**.

---

## 2. ZMPT101B Voltage Sensor (Active Transformer)

### 2.1 Working Principle
The ZMPT101B is a high-precision active voltage transformer module designed to measure AC mains voltage safely.
- It provides galvanic isolation using an onboard single-phase micro-precision voltage transformer.
- An operational amplifier circuit offsets and filters the output signal, yielding a safe $0\text{-}5\text{V}$ AC sine wave centered at $2.5\text{V}$ ($1.65\text{V}$ at the ESP32 pin after division) corresponding to the mains sine wave.

### 2.2 Mathematical Model
The AC mains voltage is modeled as:
$$v(t) = V_{peak} \sin(\omega t)$$

The sensor scales and offsets this voltage:
$$V_{sensor\_out}(t) = 1.65\text{V} + G \times v(t)$$

Where:
- $G$ is the gain/calibration coefficient set by the onboard potentiometer and software calibration factors.

---

## 3. RMS & Power Calculations

Because we are dealing with Alternating Current (AC), voltage and current alternate directions periodically ($50\text{Hz}$ or $60\text{Hz}$). To calculate power accurately, we must sample the waveforms rapidly.

### 3.1 RMS (Root Mean Square) Calculations
The RMS value represents the equivalent DC value that would deliver the same average power to a load. We approximate this in firmware by discrete sampling:

$$V_{rms} = \sqrt{\frac{1}{N} \sum_{i=1}^{N} v_i^2}$$

$$I_{rms} = \sqrt{\frac{1}{N} \sum_{i=1}^{N} i_i^2}$$

Where:
- $N$ is the total number of samples collected in a sample window (e.g. $40\text{ms}$ spanning 2 full cycles).
- $v_i$ is the $i$-th instantaneous voltage sample offset from the center ($ADC - 2048$).
- $i_i$ is the $i$-th instantaneous current sample offset from the center.

### 3.2 Power Calculations

#### Apparent Power ($S$)
Measured in Volt-Amperes (VA):
$$S = V_{rms} \times I_{rms}$$

#### Active/Real Power ($P$)
Active power is the actual work-producing power measured in Watts (W). It is computed as the average of the instantaneous powers over $N$ samples:
$$P = \frac{1}{N} \sum_{i=1}^{N} (v_i \times i_i)$$

#### Power Factor ($PF$)
Power Factor indicates how effectively electrical power is utilized (ranges from $0.0\text{ to }1.0$):
$$PF = \frac{\text{Active Power } (P)}{\text{Apparent Power } (S)}$$
- A PF close to $1.0$ represents a highly efficient resistive load (e.g., heaters, filament bulbs).
- A lower PF (e.g., $0.7\text{ to }0.85$) indicates inductive reactive loads (e.g., motors, compressors, refrigerators).

### 3.3 Energy Billing Calculations
Cumulative Energy ($E$ in kWh) is updated by integrating active power over time:
$$\Delta E \text{ (kWh)} = \frac{P \text{ (Watts)}}{1000} \times \Delta t \text{ (hours)}$$

$$E_{total} = E_{total} + \Delta E$$

$$\text{Estimated Bill } (\$) = E_{total} \times \text{Tariff Rate}$$
