SAFEROUTE - SMART EVACUATION PLANNER
=====================================

CONTENTS
--------
app.py           Flask + PySerial backend
index.html       SafeRoute dashboard
style.css        Dashboard styling
script.js        Live UI, map and route logic
requirements.txt Python dependencies
run.bat          Windows one-click launcher

START
-----
1. Install Python 3 from https://www.python.org/downloads/
   During installation, enable "Add Python to PATH".
2. Connect your NodeMCU ESP8266 to the computer using USB.
3. Close Arduino IDE Serial Monitor and any other serial terminal.
4. Double-click run.bat.
5. Wait for the browser to open at http://127.0.0.1:5000.
6. Select the ESP8266 COM port and click Connect device.

SERIAL SETTINGS
---------------
The backend expects 115200 baud. Your ESP8266 firmware should use:
    Serial.begin(115200);

Example line accepted:
Flame DO=1 | flameDetected=false | water=106 | alarmActive=false | GPS=NO FIX

GPS coordinates can be reported as:
GPS=30.733300,76.779400

IMPORTANT CONFIGURATION / SAFETY
--------------------------------
- The current serial output reports flameDetected, water and alarmActive.
  The UI displays these values from the ESP8266.
- LED status is shown with an asterisk because the supplied serial output
  does not contain a separate LED field. It is only assumed to follow
  alarmActive. Add an explicit ledActive=true/false field to firmware
  output if the LED can behave independently.
- Water threshold 300 is a TEMPORARY example only. Calibrate using real
  dry and wet readings before demonstrations or use.
  Change DEFAULT_WATER_THRESHOLD in script.js to adjust the UI threshold.
- Confirm the flame sensor's active HIGH/LOW behavior against your module
  and firmware. The UI trusts flameDetected=true/false from the ESP8266.
- GPS=NO FIX means no device coordinates are available. Route planning
  cannot produce a device-to-destination route without a valid GPS fix.
- The map uses OpenStreetMap tiles and the public OSRM demo routing service,
  so an internet connection is required for map tiles and road routing.
- Routes are advisory only. They do not account reliably for live fire,
  floodwater, blocked roads, evacuation orders or emergency restrictions.
  Do not use this prototype as a life-safety navigation system. Follow
  emergency services and verify any route with local authorities.

TROUBLESHOOTING
---------------
COM port not listed:
  - Reconnect the USB cable.
  - Check Windows Device Manager > Ports (COM & LPT).
  - Install the correct USB-to-serial driver if required.
  - Click Refresh ports in the dashboard.

Cannot connect:
  - Close Arduino Serial Monitor / other serial programs.
  - Check the selected COM port.
  - Ensure ESP8266 firmware uses 115200 baud.

Website opens but no readings:
  - Check the terminal for lines beginning "ESP8266:".
  - Ensure the ESP8266 is printing the expected field names.
  - Confirm the board is connected to the selected port.

GPS no fix:
  - Test the GPS module outdoors with a clear view of the sky.
  - Check wiring, baud rate and the GPS parser in your ESP8266 firmware.
