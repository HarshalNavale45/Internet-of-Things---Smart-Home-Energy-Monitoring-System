import os
import sys
import webbrowser
import time
import subprocess
import threading

def verify_and_install_dependencies():
    """
    Verifies that required Python packages are installed.
    Prints clear troubleshooting instructions if imports fail.
    """
    print("[INIT] Verifying system libraries and dependencies...")
    try:
        import flask
        import reportlab
        print("[SUCCESS] All libraries (Flask, ReportLab) are present.")
    except ImportError as e:
        missing_module = str(e).split("name ")[-1].replace("'", "")
        print(f"\n[WARNING] Missing library: '{missing_module}'")
        print("Please install it using the following command:")
        print("  pip install -r requirements.txt\n")
        
        # Ask to auto-install (optional)
        print("Attempting to auto-install missing packages via pip...")
        try:
            subprocess.check_call([sys.executable, "-m", "pip", "install", "-r", "requirements.txt"])
            print("[SUCCESS] Libraries installed successfully.\n")
        except Exception as inst_err:
            print(f"[ERROR] Auto-installation failed: {inst_err}")
            print("Please run 'pip install -r requirements.txt' manually before running main.py.")
            sys.exit(1)

def main():
    # 1. Verify environment
    verify_and_install_dependencies()
    
    # 2. Setup project folder structure
    workspace_dir = os.path.dirname(os.path.abspath(__file__))
    data_dir = os.path.join(workspace_dir, "data")
    outputs_dir = os.path.join(workspace_dir, "outputs")
    
    os.makedirs(data_dir, exist_ok=True)
    os.makedirs(outputs_dir, exist_ok=True)
    
    # 3. Add path to make imports work cleanly
    sys.path.append(workspace_dir)
    
    # 4. Import the app from dashboard.server
    from dashboard.server import app
    
    # 5. Delay browser opening slightly to let the Flask server initialize
    def open_browser():
        time.sleep(1.5)
        print("[LAUNCH] Launching local browser interface...")
        webbrowser.open("http://127.0.0.1:5000")
        
    browser_thread = threading.Thread(target=open_browser, daemon=True)
    browser_thread.start()
    
    # 6. Run the Flask Web Application
    print("\n" + "="*50)
    print("      VOLTSPHERE ENERGY MONITORING SERVER")
    print("="*50)
    print(" * Dashboard URL:  http://127.0.0.1:5000")
    print(" * Telemetry API:  http://127.0.0.1:5000/api/data")
    print(" * Log File Path:  " + os.path.join(data_dir, "energy_logs.csv"))
    print("="*50 + "\n")
    
    # Run server
    app.run(host='0.0.0.0', port=5000, debug=False)

if __name__ == '__main__':
    main()
