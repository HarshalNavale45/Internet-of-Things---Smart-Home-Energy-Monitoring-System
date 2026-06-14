import random
import time
from typing import Dict, Any

class SmartHomeSimulator:
    """
    Simulates real-world electrical behavior of a smart home with multiple appliances.
    Supports dynamic appliance toggling, voltage/current fluctuations,
    power factor calculations, energy accumulation, safety relay tripping,
    and threshold configurations.
    """
    
    def __init__(self, tariff_rate: float = 0.15, overload_threshold: float = 2500.0):
        # Settings
        self.tariff_rate = tariff_rate  # Cost per kWh
        self.overload_threshold = overload_threshold  # Limit in Watts

        # Electrical State
        self.base_voltage = 220.0
        self.voltage = 220.0
        self.current = 0.0
        self.active_power = 0.0
        self.apparent_power = 0.0
        self.power_factor = 1.0
        self.cumulative_energy = 0.0  # in kWh
        self.cumulative_cost = 0.0
        
        # Hardware States
        self.relay_status = True  # True = ON (Normal), False = OFF (Tripped)
        self.overload_triggered = False
        
        # Timing
        self.last_update_time = time.time()
        
        # Appliance profiles: (Power in Watts, Power Factor)
        self.appliance_profiles = {
            "Refrigerator": {"power": 180.0, "pf": 0.82, "state": True},
            "Air Conditioner": {"power": 1600.0, "pf": 0.78, "state": False},
            "Microwave": {"power": 1200.0, "pf": 0.95, "state": False},
            "Smart Lights": {"power": 80.0, "pf": 1.0, "state": True},
            "OLED TV": {"power": 150.0, "pf": 0.92, "state": False},
            "EV Charger": {"power": 3300.0, "pf": 0.98, "state": False}
        }

    def set_appliance_state(self, name: str, state: bool) -> bool:
        """Toggles the simulated ON/OFF status of an appliance."""
        if name in self.appliance_profiles:
            self.appliance_profiles[name]["state"] = state
            return True
        return False

    def set_base_voltage(self, voltage: float) -> None:
        """Sets the baseline mains voltage."""
        self.base_voltage = max(100.0, min(300.0, voltage))

    def set_overload_threshold(self, threshold: float) -> None:
        """Updates the overload trip threshold in Watts."""
        self.overload_threshold = max(500.0, threshold)

    def reset_relay(self) -> None:
        """Resets the safety relay and clears overload trip states."""
        self.relay_status = True
        self.overload_triggered = False

    def update(self) -> Dict[str, Any]:
        """
        Executes one simulation step. Calculates electrical properties
        based on active appliances, elapsed time, and safety rules.
        """
        current_time = time.time()
        time_elapsed = current_time - self.last_update_time
        self.last_update_time = current_time

        # If relay is open (OFF), no current flows and no power is consumed
        if not self.relay_status:
            # Voltage is still measured at the supply input
            self.voltage = self.base_voltage + random.uniform(-1.5, 1.5)
            self.current = 0.0
            self.active_power = 0.0
            self.apparent_power = 0.0
            self.power_factor = 1.0
            
            return self.get_state()

        # 1. Simulate Mains Voltage with small AC fluctuations
        self.voltage = self.base_voltage + random.uniform(-1.2, 1.2)

        # 2. Sum up active and apparent power contributions of ON appliances
        total_active_power = 0.0
        total_reactive_power = 0.0  # Vector sum for Apparent Power calculation

        for name, profile in self.appliance_profiles.items():
            if profile["state"]:
                p = profile["power"]
                pf = profile["pf"]
                # Add simple random operational load ripple (+/- 5%)
                ripple = random.uniform(-0.05, 0.05) * p
                p_actual = p + ripple
                
                # Active Power (Watts)
                total_active_power += p_actual
                
                # Reactive Power (VAR) = P * tan(acos(PF))
                # If PF = 1.0, reactive power is 0.
                if pf < 1.0:
                    import math
                    angle = math.acos(pf)
                    q = p_actual * math.tan(angle)
                    total_reactive_power += q

        # 3. Calculate Overall System Metrics
        self.active_power = total_active_power
        
        # Calculate Apparent Power S = sqrt(P^2 + Q^2)
        self.apparent_power = (self.active_power ** 2 + total_reactive_power ** 2) ** 0.5
        
        # System Power Factor = P / S
        if self.apparent_power > 0:
            self.power_factor = self.active_power / self.apparent_power
        else:
            self.power_factor = 1.0

        # Current (Amps) = Apparent Power / Voltage
        if self.voltage > 0:
            self.current = self.apparent_power / self.voltage
        else:
            self.current = 0.0

        # 4. Check Safety Thresholds (Overload Protection System)
        if self.active_power > self.overload_threshold:
            self.relay_status = False
            self.overload_triggered = True
            self.current = 0.0
            self.active_power = 0.0
            self.apparent_power = 0.0
            self.power_factor = 1.0
            # Automatically turn off high loads to simulate safety cut-off
            for name in ["Air Conditioner", "Microwave", "EV Charger"]:
                self.appliance_profiles[name]["state"] = False
        else:
            # 5. Accumulate Energy (kWh) and Costs (only during active state)
            # Energy = (Power / 1000) * Time in Hours
            elapsed_hours = time_elapsed / 3600.0
            delta_kwh = (self.active_power / 1000.0) * elapsed_hours
            self.cumulative_energy += delta_kwh
            self.cumulative_cost = self.cumulative_energy * self.tariff_rate

        return self.get_state()

    def get_state(self) -> Dict[str, Any]:
        """Returns the current state dictionary of the smart home system."""
        return {
            "voltage": round(self.voltage, 1),
            "current": round(self.current, 2),
            "power": round(self.active_power, 1),
            "apparent_power": round(self.apparent_power, 1),
            "power_factor": round(self.power_factor, 2),
            "energy": round(self.cumulative_energy, 4),
            "cost": round(self.cumulative_cost, 4),
            "relay_status": self.relay_status,
            "overload": self.overload_triggered,
            "overload_threshold": self.overload_threshold,
            "appliances": {name: prof["state"] for name, prof in self.appliance_profiles.items()}
        }

if __name__ == "__main__":
    # Self-test script to verify simulation calculations
    sim = SmartHomeSimulator()
    print("Testing Smart Home Simulator...")
    print("Default State:", sim.get_state())
    
    # Toggle on heavy load
    sim.set_appliance_state("Air Conditioner", True)
    sim.update()
    print("AC On State:", sim.get_state())
    
    # Simulate 5 seconds
    time.sleep(2)
    sim.update()
    print("After 2s simulation:", sim.get_state())
