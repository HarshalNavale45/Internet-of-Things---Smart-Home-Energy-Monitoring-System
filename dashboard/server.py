import os
import csv
import time
import threading
from datetime import datetime
from flask import Flask, jsonify, request, send_from_directory, send_file

# Import the simulator engine
from python_simulation.sim_engine import SmartHomeSimulator

app = Flask(__name__, static_folder="static", static_url_path="")

# Ensure required folders exist
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
OUTPUTS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "outputs")
os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(OUTPUTS_DIR, exist_ok=True)

CSV_FILE_PATH = os.path.join(DATA_DIR, "energy_logs.csv")

# Global Simulator instance
simulator = SmartHomeSimulator()

# Initialize CSV log file with headers if not exists
if not os.path.exists(CSV_FILE_PATH):
    with open(CSV_FILE_PATH, mode='w', newline='') as file:
        writer = csv.writer(file)
        writer.writerow(["Timestamp", "Voltage (V)", "Current (A)", "Power (W)", "Energy (kWh)", "Cost ($)", "Relay Status", "Overload Alert"])

# Mutex for thread-safe access to simulator state
sim_lock = threading.Lock()

# --------------------------------------------------
# BACKGROUND SIMULATION & LOGGING THREAD
# --------------------------------------------------
def run_simulation_loop():
    """Runs in the background, updating the simulator and logging data to CSV."""
    log_interval = 5.0 # Log to CSV every 5 seconds
    last_log_time = time.time()

    while True:
        with sim_lock:
            # Step the simulation forward
            state = simulator.update()
            
            # Log to CSV at set intervals
            current_time = time.time()
            if current_time - last_log_time >= log_interval:
                last_log_time = current_time
                try:
                    with open(CSV_FILE_PATH, mode='a', newline='') as file:
                        writer = csv.writer(file)
                        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                        writer.writerow([
                            timestamp,
                            state["voltage"],
                            state["current"],
                            state["power"],
                            state["energy"],
                            state["cost"],
                            "ON" if state["relay_status"] else "OFF",
                            "ALERT" if state["overload"] else "NORMAL"
                        ])
                except Exception as e:
                    print(f"Error logging to CSV: {e}")
                    
        time.sleep(1.0) # Step simulation every 1 second

# Start background thread
sim_thread = threading.Thread(target=run_simulation_loop, daemon=True)
sim_thread.start()


# --------------------------------------------------
# REST API ENDPOINTS
# --------------------------------------------------

@app.route('/')
def index():
    """Serves the main dashboard user interface."""
    return send_from_directory('static', 'index.html')

@app.route('/api/data', methods=['GET'])
def get_sensor_data():
    """Returns the current real-time energy monitoring metrics."""
    with sim_lock:
        return jsonify(simulator.get_state())

@app.route('/api/data', methods=['POST'])
def receive_hardware_telemetry():
    """
    Receives JSON POST telemetry from ESP32.
    Integrates actual hardware readings with the dashboard database.
    """
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"status": "error", "message": "Invalid JSON"}), 400

    with sim_lock:
        # Override simulation variables with physical sensor data
        simulator.voltage = data.get("voltage", simulator.voltage)
        simulator.current = data.get("current", simulator.current)
        simulator.active_power = data.get("power", simulator.active_power)
        simulator.cumulative_energy = data.get("energy", simulator.cumulative_energy)
        simulator.cumulative_cost = data.get("cost", simulator.cumulative_cost)
        simulator.relay_status = data.get("relay_status", simulator.relay_status)
        simulator.overload_triggered = data.get("overload", simulator.overload_triggered)
        
        # Calculate apparent power & power factor if not sent
        if "apparent_power" in data:
            simulator.apparent_power = data["apparent_power"]
        else:
            simulator.apparent_power = simulator.voltage * simulator.current
            
        if "power_factor" in data:
            simulator.power_factor = data["power_factor"]
        elif simulator.apparent_power > 0:
            simulator.power_factor = min(1.0, simulator.active_power / simulator.apparent_power)
        else:
            simulator.power_factor = 1.0

        # Log incoming physical telemetry straight to CSV
        try:
            with open(CSV_FILE_PATH, mode='a', newline='') as file:
                writer = csv.writer(file)
                timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                writer.writerow([
                    timestamp,
                    simulator.voltage,
                    simulator.current,
                    simulator.active_power,
                    simulator.cumulative_energy,
                    simulator.cumulative_cost,
                    "ON" if simulator.relay_status else "OFF",
                    "ALERT" if simulator.overload_triggered else "NORMAL"
                ])
        except Exception as e:
            print(f"Error logging hardware CSV: {e}")

        # Send response command back to ESP32
        response_payload = {
            "status": "success",
            "action": "none"
        }
        
        # If the user toggled the relay to reset on the dashboard, command ESP32 to reset
        if simulator.relay_status and data.get("relay_status") == False:
            response_payload["action"] = "reset_relay"
            
        return jsonify(response_payload)

@app.route('/api/control', methods=['POST'])
def control_simulation():
    """Allows control of the simulated appliances and base levels from the GUI."""
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"status": "error", "message": "Invalid configuration parameters"}), 400

    with sim_lock:
        # Toggle individual appliances
        if "appliance" in data and "state" in data:
            app_name = data["appliance"]
            state = data["state"]
            success = simulator.set_appliance_state(app_name, state)
            if not success:
                return jsonify({"status": "error", "message": f"Appliance '{app_name}' not found"}), 400
        
        # Adjust base voltage slider
        if "base_voltage" in data:
            simulator.set_base_voltage(float(data["base_voltage"]))

        # Adjust overload threshold slider
        if "overload_threshold" in data:
            simulator.set_overload_threshold(float(data["overload_threshold"]))

        return jsonify({"status": "success", "state": simulator.get_state()})

@app.route('/api/reset', methods=['POST'])
def reset_relay_state():
    """Endpoint to reset the relay after a safety trip."""
    with sim_lock:
        simulator.reset_relay()
        return jsonify({"status": "success", "message": "Safety Relay Reset. Power Restored."})

@app.route('/api/logs', methods=['GET'])
def get_log_history():
    """Reads the CSV file and returns the latest 15 logged data points."""
    logs = []
    try:
        with open(CSV_FILE_PATH, mode='r') as file:
            reader = csv.DictReader(file)
            rows = list(reader)
            # Take the last 15 entries
            for row in rows[-15:]:
                logs.append(row)
    except Exception as e:
        print(f"Error reading CSV logs: {e}")
        
    return jsonify(logs)

@app.route('/api/report', methods=['GET'])
def generate_pdf_report():
    """Generates and serves a publication-grade PDF report of energy consumption."""
    pdf_filename = f"energy_consumption_report_{int(time.time())}.pdf"
    pdf_path = os.path.join(OUTPUTS_DIR, pdf_filename)
    
    try:
        # Read data from CSV
        rows = []
        with open(CSV_FILE_PATH, mode='r') as file:
            reader = csv.reader(file)
            header = next(reader)
            rows = list(reader)
        
        # Select last 25 entries for summary representation in the report
        report_rows = rows[-25:] if len(rows) > 25 else rows
        
        # Metrics aggregations
        if rows:
            voltages = [float(r[1]) for r in rows if r[1]]
            currents = [float(r[2]) for r in rows if r[2]]
            powers = [float(r[3]) for r in rows if r[3]]
            energies = [float(r[4]) for r in rows if r[4]]
            costs = [float(r[5]) for r in rows if r[5]]
            
            avg_v = round(sum(voltages) / len(voltages), 1) if voltages else 220.0
            max_p = round(max(powers), 1) if powers else 0.0
            total_kwh = round(energies[-1], 4) if energies else 0.0
            total_bill = round(costs[-1], 2) if costs else 0.0
        else:
            avg_v, max_p, total_kwh, total_bill = 220.0, 0.0, 0.0, 0.0
            
        # Compile PDF using ReportLab
        from reportlab.lib.pagesizes import letter
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib import colors
        
        doc = SimpleDocTemplate(pdf_path, pagesize=letter,
                                rightMargin=40, leftMargin=40, topMargin=40, bottomMargin=40)
        story = []
        styles = getSampleStyleSheet()
        
        # Custom styles for modern dashboard look
        title_style = ParagraphStyle(
            'ReportTitle',
            parent=styles['Heading1'],
            fontName='Helvetica-Bold',
            fontSize=24,
            textColor=colors.HexColor('#0f172a'), # slate-900
            spaceAfter=6
        )
        subtitle_style = ParagraphStyle(
            'ReportSubtitle',
            parent=styles['Normal'],
            fontName='Helvetica',
            fontSize=10,
            textColor=colors.HexColor('#64748b'), # slate-500
            spaceAfter=20
        )
        section_heading = ParagraphStyle(
            'SectionHeading',
            parent=styles['Heading2'],
            fontName='Helvetica-Bold',
            fontSize=14,
            textColor=colors.HexColor('#0284c7'), # sky-600
            spaceBefore=15,
            spaceAfter=10
        )
        body_style = ParagraphStyle(
            'Body',
            parent=styles['Normal'],
            fontName='Helvetica',
            fontSize=9,
            textColor=colors.HexColor('#334155'), # slate-700
            leading=12
        )
        
        # Header Section
        story.append(Paragraph("Smart Home Energy Consumption Report", title_style))
        story.append(Paragraph(f"Generated on: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')} | IoT Course Project proof of work", subtitle_style))
        
        # Summary KPI Cards (Table layout)
        kpi_data = [
            [
                Paragraph("<b>Average Voltage:</b>", body_style),
                Paragraph(f"{avg_v} V", body_style),
                Paragraph("<b>Peak Power Demand:</b>", body_style),
                Paragraph(f"{max_p} W", body_style)
            ],
            [
                Paragraph("<b>Total Energy Used:</b>", body_style),
                Paragraph(f"{total_kwh} kWh", body_style),
                Paragraph("<b>Estimated Costs:</b>", body_style),
                Paragraph(f"${total_bill}", body_style)
            ]
        ]
        kpi_table = Table(kpi_data, colWidths=[120, 120, 120, 120])
        kpi_table.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
            ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
            ('PADDING', (0,0), (-1,-1), 8),
            ('BOX', (0,0), (-1,-1), 1, colors.HexColor('#e2e8f0')),
            ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor('#f1f5f9')),
        ]))
        
        story.append(Paragraph("System Summary Metrics", section_heading))
        story.append(kpi_table)
        story.append(Spacer(1, 15))
        
        # Detailed Logs Table
        story.append(Paragraph("Detailed Telemetry Logs (Recent 25 Readings)", section_heading))
        
        table_headers = [Paragraph(f"<b>{col}</b>", body_style) for col in ["Timestamp", "Voltage (V)", "Current (A)", "Power (W)", "Energy (kWh)", "Cost ($)", "Relay"]]
        table_data = [table_headers]
        
        for r in report_rows:
            table_data.append([
                Paragraph(r[0], body_style),
                Paragraph(r[1], body_style),
                Paragraph(r[2], body_style),
                Paragraph(r[3], body_style),
                Paragraph(r[4][:6] if len(r[4]) > 6 else r[4], body_style),
                Paragraph(f"${float(r[5]):.2f}" if r[5] else "$0.00", body_style),
                Paragraph(r[6], ParagraphStyle('Status', parent=body_style, textColor=colors.HexColor('#22c55e') if r[6] == 'ON' else colors.HexColor('#ef4444')))
            ])
            
        logs_table = Table(table_data, colWidths=[110, 65, 65, 65, 75, 65, 55])
        logs_table.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#0f172a')),
            ('TEXTCOLOR', (0,0), (-1,0), colors.white),
            ('BOTTOMPADDING', (0,0), (-1,0), 6),
            ('TOPPADDING', (0,0), (-1,0), 6),
            ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafc')]),
            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
            ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
            ('PADDING', (0,1), (-1,-1), 4),
        ]))
        
        story.append(logs_table)
        
        # Build document
        doc.build(story)
        
        return send_file(pdf_path, as_attachment=True)
        
    except Exception as e:
        print(f"Error generating PDF report: {e}")
        return jsonify({"status": "error", "message": f"Could not generate PDF: {str(e)}"}), 500


if __name__ == '__main__':
    # Flask Web server binds to standard port 5000, visible to local network
    app.run(host='0.0.0.0', port=5000, debug=False)
