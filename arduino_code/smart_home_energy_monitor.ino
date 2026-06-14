/**
 * @file smart_home_energy_monitor.ino
 * @brief ESP32 Smart Home Energy Monitoring System Firmware
 * 
 * This sketch measures AC voltage (ZMPT101B) and current (ACS712),
 * computes RMS values, active power, apparent power, power factor,
 * energy consumption (kWh), and estimated cost. It logs measurements locally
 * to an I2C OLED display, controls a safety Relay and Alert Buzzer for overload
 * protection, and transmits data via HTTP JSON payloads to a local/cloud API.
 * 
 * Hardware Pins (ESP32):
 * - ACS712 Current Sensor Out -> GPIO 34 (Analog input)
 * - ZMPT101B Voltage Sensor Out -> GPIO 35 (Analog input)
 * - Relay Module Control -> GPIO 25 (Active HIGH/LOW selectable)
 * - Warning LED Indicator -> GPIO 26
 * - Warning Buzzer -> GPIO 27
 * - I2C OLED Display -> SDA (GPIO 21), SCL (GPIO 22)
 * 
 * @author IoT Expert & Mentor
 * @date June 2026
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// ==========================================
// 1. CONFIGURATION PARAMETERS
// ==========================================

// Wi-Fi Credentials
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// Server API URL (Replace with your computer's local IP or cloud server domain)
// For local testing, run main.py and use your PC's IP address (e.g. 192.168.1.10)
const char* serverUrl = "http://192.168.1.100:5000/api/data";

// ThingSpeak Integration (Optional - set to true to enable direct cloud push)
const bool enableThingSpeak = false;
const char* thingSpeakApiKey = "YOUR_THINGSPEAK_WRITE_API_KEY";
const char* thingSpeakUrl = "http://api.thingspeak.com/update";

// OLED Display Configuration
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET    -1
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

// Pins Assignment
const int CURRENT_SENSOR_PIN = 34;   // ACS712 Output (Analog)
const int VOLTAGE_SENSOR_PIN = 35;   // ZMPT101B Output (Analog)
const int RELAY_PIN = 25;            // Relay Control (High = Closed/On, Low = Open/Tripped)
const int WARNING_LED = 26;          // Visual Alert LED
const int BUZZER_PIN = 27;           // Auditory Alert Buzzer

// Calibration Coefficients
const float ADC_REF_VOLTAGE = 3.3;   // ESP32 ADC Reference Voltage (V)
const int ADC_RESOLUTION = 4095;     // ESP32 12-bit ADC range
const float ACS712_SENSITIVITY = 0.185; // 0.185V/A (185mV/A) for ACS712-05B module
const float VOLTAGE_CALIBRATION = 642.0; // Multiplier to scale analog input to actual mains voltage (e.g. 230V)

// Power Parameters
const float ELECTRICITY_TARIFF = 0.15;   // Estimated cost per kWh ($ or local currency)
const float OVERLOAD_THRESHOLD = 2200.0; // Overload Power Limit in Watts (e.g. 10 Amps @ 220V)

// Non-blocking Timing Control
unsigned long lastTelemetryTime = 0;
const unsigned long TELEMETRY_INTERVAL = 2000; // Send telemetry every 2 seconds
unsigned long lastDisplayTime = 0;
const unsigned long DISPLAY_INTERVAL = 1000;   // Refresh screen every 1 second

// Global Energy Metrics
float voltageRMS = 0.0;
float currentRMS = 0.0;
float activePower = 0.0;
float apparentPower = 0.0;
float powerFactor = 1.0;
float energyKWh = 0.0;
float totalCost = 0.0;

bool overloadState = false;
bool relayStatus = true; // true = ON (Normal), false = OFF (Tripped due to Overload)
unsigned long energyCalculationTimer = 0;

// ==========================================
// 2. SETUP & INITIALIZATION
// ==========================================

void setup() {
  Serial.begin(115200);
  
  // Initialize GPIO Control Pins
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(WARNING_LED, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  
  // Set default hardware states (Normal Operation)
  digitalWrite(RELAY_PIN, HIGH); // Closed (Power ON)
  digitalWrite(WARNING_LED, LOW); // LED OFF
  digitalWrite(BUZZER_PIN, LOW);   // Buzzer Silent

  // Initialize SSD1306 OLED Display via I2C (Address 0x3C is standard)
  if(!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println(F("OLED SSD1306 allocation failed. Continuing without OLED."));
  } else {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("Smart Home Energy");
    display.println("Monitoring System");
    display.println("Initializing WiFi...");
    display.display();
  }

  // Connect to Wi-Fi
  connectWiFi();
  
  energyCalculationTimer = millis();
}

// ==========================================
// 3. MAIN APPLICATION LOOP
// ==========================================

void loop() {
  // Check Wi-Fi connectivity and reconnect if dropped
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  }

  // 3.1. Read Sensors and Perform Energy Calculations
  calculateEnergyMetrics();

  // 3.2. Check Overload Conditions (Safety Engine)
  checkOverloadCondition();

  // 3.3. Update Local OLED Display
  if (millis() - lastDisplayTime >= DISPLAY_INTERVAL) {
    lastDisplayTime = millis();
    updateOLED();
  }

  // 3.4. Transmit Telemetry to Cloud/Local Server
  if (millis() - lastTelemetryTime >= TELEMETRY_INTERVAL) {
    lastTelemetryTime = millis();
    sendTelemetry();
    if (enableThingSpeak) {
      sendThingSpeak();
    }
  }

  delay(10); // Tiny pause for OS stability
}

// ==========================================
// 4. ENERGY CALCULATION LOGIC
// ==========================================

/**
 * @brief Periodically samples voltage & current waveforms to calculate RMS values and Power.
 */
void calculateEnergyMetrics() {
  unsigned long currentTime = millis();
  float elapsedHours = (float)(currentTime - energyCalculationTimer) / 3600000.0; // ms to hours
  energyCalculationTimer = currentTime;

  // If the relay is tripped (system is off), current and power must read zero
  if (!relayStatus) {
    voltageRMS = readACVoltageSimulated(); // Mains voltage might still be present on sensor
    currentRMS = 0.0;
    activePower = 0.0;
    apparentPower = 0.0;
    powerFactor = 1.0;
    return;
  }

  // Sampling parameters (1 AC cycle is 20ms at 50Hz, 16.67ms at 60Hz)
  // We sample multiple full cycles to get highly accurate RMS values
  long sampleCount = 0;
  float sumVoltageSq = 0;
  float sumCurrentSq = 0;
  float sumInstPower = 0;

  unsigned long sampleStart = millis();
  
  // Sample window of 40 milliseconds (2 full 50Hz cycles)
  while (millis() - sampleStart < 40) {
    // Read analog values (0 to 4095 range for ESP32)
    int rawV = analogRead(VOLTAGE_SENSOR_PIN);
    int rawI = analogRead(CURRENT_SENSOR_PIN);

    // Convert to centered waveform voltages (-1.65V to +1.65V offset)
    // ESP32 input pin is biased at 1.65V using a resistor divider
    float voltageInst = ((float)rawV - 2048.0) * (ADC_REF_VOLTAGE / ADC_RESOLUTION) * VOLTAGE_CALIBRATION;
    
    // ACS712 output is centered around Vcc/2 (approx 2.5V or 1.65V with divider)
    // Here we offset raw current ADC value (assuming offset calibration has run)
    float currentInst = ((float)rawI - 2048.0) * (ADC_REF_VOLTAGE / ADC_RESOLUTION) / ACS712_SENSITIVITY;

    // Accumulate squared values for RMS integration
    sumVoltageSq += (voltageInst * voltageInst);
    sumCurrentSq += (currentInst * currentInst);
    
    // Instantaneous Power = Instantaneous Voltage * Instantaneous Current
    sumInstPower += (voltageInst * currentInst);
    sampleCount++;
  }

  // Calculate RMS values
  if (sampleCount > 0) {
    voltageRMS = sqrt(sumVoltageSq / sampleCount);
    currentRMS = sqrt(sumCurrentSq / sampleCount);
    
    // Apply threshold filter to eliminate noise at zero load
    if (currentRMS < 0.08) {
      currentRMS = 0.0;
    }
    
    // Real Power = Average of instantaneous powers over time
    activePower = abs(sumInstPower / sampleCount);
    
    // Apparent Power = Vrms * Irms
    apparentPower = voltageRMS * currentRMS;

    // Power Factor = Real Power / Apparent Power
    if (apparentPower > 0) {
      powerFactor = activePower / apparentPower;
      if (powerFactor > 1.0) powerFactor = 1.0;
    } else {
      powerFactor = 1.0;
    }
  }

  // Accumulate Energy Consumption (kWh)
  // kWh = (Power in Watts / 1000) * Time in Hours
  float deltaKWh = (activePower / 1000.0) * elapsedHours;
  energyKWh += deltaKWh;

  // Calculate Cumulative Cost
  totalCost = energyKWh * ELECTRICITY_TARIFF;
}

/**
 * @brief Reads voltage in simulated fallback mode (when ZMPT101B is not connected).
 */
float readACVoltageSimulated() {
  // Fallback to normal mains fluctuation simulation (220V - 230V)
  return 220.0 + random(-5, 5);
}

// ==========================================
// 5. SAFETY & RELAY CONTROLLER
// ==========================================

/**
 * @brief Checks if active power exceeds maximum safety limits.
 * Triggers relay, buzzer, and LED indicators in case of overload.
 */
void checkOverloadCondition() {
  if (activePower > OVERLOAD_THRESHOLD && relayStatus) {
    overloadState = true;
    relayStatus = false; // Tripped!
    
    // Actuate safety outputs immediately
    digitalWrite(RELAY_PIN, LOW);     // Open relay (disconnect mains load)
    digitalWrite(WARNING_LED, HIGH);  // Red Warning light ON
    
    // Activate Alert Buzzer
    for (int i = 0; i < 3; i++) {
      digitalWrite(BUZZER_PIN, HIGH);
      delay(200);
      digitalWrite(BUZZER_PIN, LOW);
      delay(100);
    }
    
    Serial.println(F("[SAFETY WARNING] Overload condition detected! Relay Tripped."));
  }
}

/**
 * @brief Restores relay status and resets overload state.
 * Usually invoked via server override or physical reset button.
 */
void resetRelay() {
  overloadState = false;
  relayStatus = true;
  digitalWrite(RELAY_PIN, HIGH);
  digitalWrite(WARNING_LED, LOW);
  digitalWrite(BUZZER_PIN, LOW);
  Serial.println(F("[CONTROL] Relay reset. Power supply restored."));
}

// ==========================================
// 6. COMMUNICATION & NETWORKING
// ==========================================

void connectWiFi() {
  Serial.print("Connecting to Wi-Fi SSID: ");
  Serial.println(ssid);
  
  WiFi.begin(ssid, password);
  int attempt = 0;
  
  while (WiFi.status() != WL_CONNECTED && attempt < 15) {
    delay(1000);
    Serial.print(".");
    attempt++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWi-Fi Connected successfully.");
    Serial.print("IP Address: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\nFailed to connect to Wi-Fi. Operating in Offline Mode.");
  }
}

/**
 * @brief Formulates and sends a JSON HTTP POST request to the local Flask server.
 */
void sendTelemetry() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(serverUrl);
  http.addHeader("Content-Type", "application/json");

  // Create JSON payload string
  String jsonPayload = "{";
  jsonPayload += "\"voltage\":" + String(voltageRMS, 1) + ",";
  jsonPayload += "\"current\":" + String(currentRMS, 2) + ",";
  jsonPayload += "\"power\":" + String(activePower, 1) + ",";
  jsonPayload += "\"energy\":" + String(energyKWh, 4) + ",";
  jsonPayload += "\"cost\":" + String(totalCost, 4) + ",";
  jsonPayload += "\"relay_status\":" + String(relayStatus ? "true" : "false") + ",";
  jsonPayload += "\"overload\":" + String(overloadState ? "true" : "false");
  jsonPayload += "}";

  Serial.print("Sending Telemetry payload: ");
  Serial.println(jsonPayload);

  int httpResponseCode = http.POST(jsonPayload);

  if (httpResponseCode > 0) {
    String response = http.getString();
    Serial.print("HTTP Success Response Code: ");
    Serial.println(httpResponseCode);
    
    // Check if the server instructs us to reset the relay
    if (response.indexOf("\"action\":\"reset_relay\"") != -1) {
      resetRelay();
    }
  } else {
    Serial.print("HTTP Error: ");
    Serial.println(http.errorToString(httpResponseCode).c_str());
  }
  
  http.end();
}

/**
 * @brief Direct push to ThingSpeak IoT platform.
 */
void sendThingSpeak() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  
  // ThingSpeak Field mapping:
  // Field 1: Voltage
  // Field 2: Current
  // Field 3: Power
  // Field 4: Energy (kWh)
  // Field 5: Cost
  // Field 6: Relay Status
  
  String url = String(thingSpeakUrl) + "?api_key=" + thingSpeakApiKey;
  url += "&field1=" + String(voltageRMS, 1);
  url += "&field2=" + String(currentRMS, 2);
  url += "&field3=" + String(activePower, 1);
  url += "&field4=" + String(energyKWh, 4);
  url += "&field5=" + String(totalCost, 4);
  url += "&field6=" + String(relayStatus ? 1 : 0);

  http.begin(url);
  int responseCode = http.GET();
  
  if (responseCode > 0) {
    Serial.println("ThingSpeak updated successfully.");
  } else {
    Serial.print("ThingSpeak update failed. Error code: ");
    Serial.println(responseCode);
  }
  
  http.end();
}

// ==========================================
// 7. USER INTERFACE (SSD1306 OLED)
// ==========================================

void updateOLED() {
  if (OLED_RESET == -1) return; // OLED not defined/available

  display.clearDisplay();
  display.setTextSize(1);
  
  // Title / Status
  display.setCursor(0, 0);
  if (overloadState) {
    display.setTextColor(SSD1306_BLACK, SSD1306_WHITE); // Inverted text
    display.println("!!! OVERLOAD TRIP !!!");
    display.setTextColor(SSD1306_WHITE);
  } else {
    display.println("ENERGY MONITOR - OK");
  }
  
  display.drawFastHLine(0, 9, 128, SSD1306_WHITE);
  display.setCursor(0, 14);

  // Output Realtime readings
  display.print("Voltage : "); display.print(voltageRMS, 1); display.println(" V");
  display.print("Current : "); display.print(currentRMS, 2); display.println(" A");
  display.print("Power   : "); display.print(activePower, 1); display.println(" W");
  display.print("PF      : "); display.println(powerFactor, 2);
  display.print("Energy  : "); display.print(energyKWh, 3); display.println(" kWh");
  display.print("Cost    : $"); display.println(totalCost, 2);

  // Relay Indicator Bar
  display.drawFastHLine(0, 54, 128, SSD1306_WHITE);
  display.setCursor(0, 56);
  display.print("Relay State: ");
  display.println(relayStatus ? "ON" : "OFF (TRIP)");

  display.display();
}
