from pathlib import Path
from flask import Flask, jsonify, request, send_from_directory
import serial
import serial.tools.list_ports
import threading
import re
import time

BASE_DIR = Path(__file__).resolve().parent
app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")
BAUD_RATE = 115200

ser = None
serial_lock = threading.Lock()
data_lock = threading.Lock()

sensor_data = {
    "connected": False,
    "fire": False,
    "fireDO": None,
    "water": None,
    "alarm": False,
    "gps": False,
    "latitude": None,
    "longitude": None,
    "lastUpdate": None,
    "error": "Device not connected"
}

def parse_serial_line(line):
    """Parse the ESP8266 line format printed by the user's firmware."""
    do_match = re.search(r"Flame\s+DO\s*=\s*(\d+)", line, re.I)
    fire_match = re.search(r"flameDetected\s*=\s*(true|false)", line, re.I)
    water_match = re.search(r"\bwater\s*=\s*(\d+)", line, re.I)
    alarm_match = re.search(r"alarmActive\s*=\s*(true|false)", line, re.I)

    # Supported GPS formats: GPS=30.7333,76.7794 or GPS=30.7333 76.7794
    gps_match = re.search(
        r"GPS\s*=\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)",
        line, re.I
    )
    no_fix = "GPS=NO FIX" in line.upper() or "GPS = NO FIX" in line.upper()

    changed = any((do_match, fire_match, water_match, alarm_match, gps_match, no_fix))
    if not changed:
        return

    with data_lock:
        if do_match:
            sensor_data["fireDO"] = int(do_match.group(1))
        if fire_match:
            sensor_data["fire"] = fire_match.group(1).lower() == "true"
        if water_match:
            sensor_data["water"] = int(water_match.group(1))
        if alarm_match:
            sensor_data["alarm"] = alarm_match.group(1).lower() == "true"

        if gps_match:
            lat, lon = float(gps_match.group(1)), float(gps_match.group(2))
            if -90 <= lat <= 90 and -180 <= lon <= 180:
                sensor_data.update(gps=True, latitude=lat, longitude=lon)
        elif no_fix:
            sensor_data.update(gps=False, latitude=None, longitude=None)

        sensor_data.update(
            connected=True,
            lastUpdate=time.strftime("%H:%M:%S"),
            error=None
        )

def serial_reader():
    global ser
    while True:
        current = ser
        if current is None:
            time.sleep(0.25)
            continue
        try:
            if not current.is_open:
                time.sleep(0.25)
                continue
            raw = current.readline().decode("utf-8", errors="ignore").strip()
            if raw:
                print("ESP8266:", raw)
                parse_serial_line(raw)
        except (serial.SerialException, OSError) as exc:
            print("Serial connection lost:", exc)
            with data_lock:
                sensor_data.update(connected=False, error=str(exc))
            try:
                current.close()
            except Exception:
                pass
            if ser is current:
                ser = None
        except Exception as exc:
            print("Serial read error:", exc)
            time.sleep(0.5)

@app.route("/")
def home():
    return send_from_directory(BASE_DIR, "index.html")

@app.route("/api/ports")
def get_ports():
    ports = [
        {"device": p.device, "description": p.description}
        for p in serial.tools.list_ports.comports()
    ]
    return jsonify(ports)

@app.route("/api/connect", methods=["POST"])
def connect_device():
    global ser
    body = request.get_json(silent=True) or {}
    port = str(body.get("port", "")).strip()
    if not port:
        return jsonify(success=False, message="Select a serial port first."), 400

    try:
        if ser and ser.is_open:
            ser.close()
        candidate = serial.Serial(port=port, baudrate=BAUD_RATE, timeout=1)
        time.sleep(2)  # ESP8266 may reset when serial opens
        ser = candidate
        with data_lock:
            sensor_data.update(
                connected=True, error=None, lastUpdate=None,
                fire=False, fireDO=None, water=None, alarm=False,
                gps=False, latitude=None, longitude=None
            )
        return jsonify(success=True, message=f"Connected to {port} at {BAUD_RATE} baud.")
    except Exception as exc:
        ser = None
        with data_lock:
            sensor_data.update(connected=False, error=str(exc))
        return jsonify(success=False, message=str(exc)), 500

@app.route("/api/disconnect", methods=["POST"])
def disconnect_device():
    global ser
    current, ser = ser, None
    try:
        if current and current.is_open:
            current.close()
    except Exception:
        pass
    with data_lock:
        sensor_data.update(connected=False, error="Device disconnected")
    return jsonify(success=True)

@app.route("/api/status")
def get_status():
    with data_lock:
        result = dict(sensor_data)
    result["waterThreshold"] = int(request.args.get("waterThreshold", 300))
    threshold = result["waterThreshold"]
    result["waterHazard"] = (
        result["water"] is not None and result["water"] >= threshold
    )
    result["hazard"] = bool(result["fire"] or result["waterHazard"])
    return jsonify(result)

if __name__ == "__main__":
    threading.Thread(target=serial_reader, daemon=True).start()
    print("\nSafeRoute server: http://127.0.0.1:5000")
    print(f"Serial baud rate: {BAUD_RATE}")
    app.run(host="127.0.0.1", port=5000, debug=False, threaded=True)
