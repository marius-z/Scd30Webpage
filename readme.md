# SCD30 Webpage

This project runs on an Arduino Nano 33 IoT with a connected SCD30 CO₂ sensor.
It continuously reads and caches CO₂, temperature, and humidity values from the SCD30 sensor.
A web server provides access to those readings via a web page and a web API.

![alt text](doc/example.png)

## Hardware

- Arduino Nano 33 IoT
  - 48 MHz, Flash 256 KB, SRAM 32 KB, EEPROM N/A
- SCD30 sensor
  - CO₂, temperature, and humidity readings every 2 seconds

## Features
- 1-day cache with one reading every minute (≈ 14.4 KB)
  - consumes ~45% of RAM (no EEPROM; Flash is not suitable for frequent writes)
- Web server
  - binary and JSON (experimental) endpoints: `/current`, `/cache`, and `/debug`
  - serves static gzipped files from `wwwroot/`
- Web app
  - retrieves the CO₂ cache, then continuously requests updates to refresh the display
  - displays a chart showing CO₂ and temperature
  - shows debug and API information

## Performance
  ![alt text](doc/net.png)

## Requirements

- Arduino Nano 33 IoT
- SCD30 sensor
- [Arduino IDE or CLI](https://arduino.cc) or [PlatformIO](https://platformio.org/)
- Libraries:
  - `arduino:samd@1.8.14` (Nano 33 IoT)
  - `arduino-libraries/WiFiNINA@^2.0.1` (Nano 33 IoT WiFi)
  - `sparkfun/SparkFun SCD30 Arduino Library@^1.0.20` (SCD30)

Regenerating the `wwwroot` assets requires:
- [Node.js + npm](https://nodejs.org/) (for web asset generation)

## Getting Started

1. Clone this repository.
2. Connect the device via USB.
3. Ensure `WIFI_SSID`, `WIFI_PASS`, and your IDE/libraries are correctly configured.
4. Upload the firmware.
5. Navigate to `http://<arduino_ip>/` in a browser.


## Web assets handling
The Nano 33 IoT's hardware is limited and cannot perform runtime gzip compression.
Web assets from `wwwroot` are used to generate `include/wwwroot.generated.h`.

| Asset | symbol | handling | gzipped |
|--------------|-----------|-----------------------------------|--------|
| index.html | `index_html` | minified (html-minifier-terser) | ✅ |
| index.js | `index_js` | bundled and minified (esbuild) | ✅ |
| index.css | `index_css` | minified (clean-css) | ✅ |
| favicon.ico | `favicon_ico` | - | ✅ |


### Regenerate assets
- Requires Node.js and npm installed.
- Uses `esbuild`, `clean-css`, and `html-minifier-terser` for minification.
- Gzips assets.
- Usage:
  - Install npm dependencies once:
    ```bash
    npm install
    ```
  - Regenerate assets with:
    ```bash
    npm run generate-assets
    ```

## Project Structure
| Directory | Description |
|-----------|-------------|
| `Scd30Web.ino` | Firmware source |
| `scripts/` | npm scripts (generate-assets & debug-server) |
| `wwwroot/` | Asset source |
| `include/` | C++ and asset headers (generated) |

## Issues
- JSON cache endpoint is slow some times and rarely returns corrupt JSON.

## Future
- Add WiFi AccessPoint mode
- Add a second mode that provides readings every 2 s (SCD30 interval).