# Circuit Diagram & Hardware Wiring Guide

This document explains the physical electrical connections for the **Smart Home Energy Monitoring System** using the ESP32 microcontroller, current sensor (ACS712), AC voltage sensor (ZMPT101B), I2C OLED display, active relay switch, and warning indicators.

---

## ⚠️ Important Engineering Note: ESP32 Voltage Protection
> [!WARNING]
> - **ACS712 and ZMPT101B** operate on **5V VCC** to ensure optimal sensor performance and reading accuracy.
> - The **ESP32 Analog-to-Digital Converter (ADC) pins** are strictly **3.3V tolerant**.
> - Feeding a raw 5V analog signal into the ESP32 can damage the microcontroller.
> - **Solution**: Implement a simple resistor voltage divider (e.g., $10\text{ k}\Omega$ and $20\text{ k}\Omega$ resistors) on the analog output pin of the sensors before connecting to the ESP32 GPIO inputs. This scales the $0\text{-}5\text{V}$ range down to a safe $0\text{-}3.3\text{V}$ range.

---

## Connection Mapping Table

| Component | Pin Label | ESP32 GPIO Pin | Description | Volt Level |
| :--- | :--- | :--- | :--- | :--- |
| **ESP32** | GND | GND | Common ground loop | - |
| **ESP32** | 5V / VIN | 5V / VIN | Mains supply (USB power or external 5V) | 5V |
| **ESP32** | 3.3V | 3.3V | Logic reference level | 3.3V |
| **ACS712 Current Sensor** | VCC | 5V / VIN | Sensor power supply | 5V |
| **ACS712 Current Sensor** | GND | GND | Ground connection | 0V |
| **ACS712 Current Sensor** | OUT | GPIO 34 (Analog) | Analog Current signal (via voltage divider) | 3.3V max |
| **ZMPT101B Voltage Sensor**| VCC | 5V / VIN | Sensor power supply | 5V |
| **ZMPT101B Voltage Sensor**| GND | GND | Ground connection | 0V |
| **ZMPT101B Voltage Sensor**| OUT | GPIO 35 (Analog) | Analog Voltage signal (via voltage divider) | 3.3V max |
| **Relay Module** | VCC | 5V / VIN | Relay coil power supply | 5V |
| **Relay Module** | GND | GND | Ground connection | 0V |
| **Relay Module** | IN | GPIO 25 (Digital) | Relay control signal (HIGH=ON, LOW=OFF) | 3.3V |
| **SSD1306 OLED Display** | VCC | 3.3V | Screen supply power | 3.3V |
| **SSD1306 OLED Display** | GND | GND | Ground connection | 0V |
| **SSD1306 OLED Display** | SDA | GPIO 21 (SDA) | I2C Serial Data line | 3.3V |
| **SSD1306 OLED Display** | SCL | GPIO 22 (SCL) | I2C Serial Clock line | 3.3V |
| **Active Alert Buzzer** | (+) | GPIO 27 (Digital) | Trigger buzzer on alert (HIGH = Buzz) | 3.3V |
| **Active Alert Buzzer** | (-) | GND | Ground connection | 0V |
| **Warning Indicator LED** | Anode (+) | GPIO 26 (Digital) | Overload Red LED indicator (via 220Ω resistor)| 3.3V |
| **Warning Indicator LED** | Cathode (-)| GND | Ground connection | 0V |

---

## Schematic Diagram (Mermaid)

This diagram visualizes the wiring architecture of the system:

```mermaid
graph TD
    subgraph Microcontroller
        ESP[ESP32 Development Board]
    end

    subgraph Sensors
        ACS[ACS712 Current Sensor]
        ZMP[ZMPT101B AC Voltage Sensor]
    end

    subgraph Outputs
        OLED[SSD1306 OLED Screen]
        RLY[5V Relay Module]
        LEDZ[Warning LED]
        BUZ[Active Alert Buzzer]
    end

    subgraph High_Voltage_AC_Line
        MAINS_L[Mains Phase Line - AC 220V]
        MAINS_N[Mains Neutral Line]
        LOAD[Household Appliance / Load]
    end

    %% Low Voltage DC Power Distribution
    ESP -->|5V Out| ACS
    ESP -->|5V Out| ZMP
    ESP -->|5V Out| RLY
    ESP -->|3.3V Out| OLED
    ESP -->|GND| ACS
    ESP -->|GND| ZMP
    ESP -->|GND| RLY
    ESP -->|GND| OLED
    ESP -->|GND| LEDZ
    ESP -->|GND| BUZ

    %% Signals from Sensors to ESP32
    ACS -.->|OUT 0-5V via Resistor Divider| ESP
    ESP -.->|GPIO 34 ADC| ESP
    ZMP -.->|OUT 0-5V via Resistor Divider| ESP
    ESP -.->|GPIO 35 ADC| ESP

    %% Control Lines from ESP32 to Outputs
    ESP ===>|GPIO 21 SDA| OLED
    ESP ===>|GPIO 22 SCL| OLED
    ESP ===>|GPIO 25 Control| RLY
    ESP ===>|GPIO 26 Output| LEDZ
    ESP ===>|GPIO 27 PWM/Output| BUZ

    %% High Voltage AC Loop
    MAINS_L ===>|Line Phase| ZMP
    MAINS_N ===>|Line Neutral| ZMP
    MAINS_L ===>|Serial Phase| ACS
    ACS ===>|Phase Through| RLY
    RLY ===>|Relay Switched Phase| LOAD
    MAINS_N ===>|Direct Neutral| LOAD
```

---

## Hardware Connection Steps

1. **AC Mains Isolation**: Ensure your AC power source is completely disconnected before touching any terminal blocks. 
2. **Current Measurement Loop**: Wire the AC Phase line in series with the ACS712 screw terminal blocks (`IP+` and `IP-`).
3. **Voltage Measurement Loop**: Wire the AC Phase line and Neutral line in parallel to the primary terminal blocks of the ZMPT101B transformer module.
4. **Relay Switched Output**: Wire the output terminal of the ACS712 to the `Common (COM)` terminal of the Relay, and wire the `Normally Open (NO)` terminal of the Relay to the Phase input of the household appliance (load).
5. **Logic Connections**: Assemble the low-voltage DC signals on a breadboard or custom PCB according to the connection mapping table above. Ensure that the resistor dividers are correctly aligned on GPIO 34 and GPIO 35.
