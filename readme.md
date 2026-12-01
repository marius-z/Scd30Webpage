# SCD30 Webpage

This project runs on an Arduino Nano 33 IoT with a connected SCD30 CO₂ sensor.
It continuously reads and caches CO₂, temperature, and humidity values from the SCD30 sensor.
A web server provides access to those readings via a web page and a web API.

![WebApp](doc/example.png)

## Features
- 1-day cache with one reading every minute (≈ 14.4 KB)
  - consumes ~45% of RAM (no EEPROM; Flash is not suitable for frequent writes)
- WebServer
  - serves API endpoints (binary and JSON): `/current`, `/cache`, and `/debug`
  - serves WebApp as bundled and gzipped files from flash memory.
- WebApp
  - retrieves the CO₂ cache, then continuously requests updates to refresh the display
  - displays a chart and table for CO₂ and temperature data
  - shows debug and API information

## Requirements & Hardware

- Arduino Nano 33 IoT
  - 48 MHz, Flash 256 KB, SRAM 32 KB, EEPROM N/A
- SCD30 sensor
  - CO₂, temperature, and humidity readings every 2 seconds
- [Arduino IDE or CLI](https://arduino.cc) or [PlatformIO](https://platformio.org/)
- Libraries:
  - `arduino:samd@1.8.14` (Nano 33 IoT)
  - `arduino-libraries/WiFiNINA@^2.0.1` (Nano 33 IoT WiFi)
  - `sparkfun/SparkFun SCD30 Arduino Library@^1.0.20` (SCD30)

## Project Structure
| Directory | Description |
|-----------|-------------|
| `Scd30Web.ino` | Firmware source |
| `scripts/` | npm scripts (generate-assets & debug-server) |
| `wwwroot/` | Web assets |
| `include/` | C++ and generated asset headers |

## Getting Started

1. Clone this repository.
2. Connect the device via USB.
3. Ensure `WIFI_SSID`, `WIFI_PASS` and your IDE/libraries are correctly configured.
4. Upload the firmware.
5. Navigate to `http://<arduino_ip>/` in a browser.

## Web assets
The `generate-assets` script handles Web assets from  `wwwroot` and generates `include/wwwroot.generated.h`.
This `wwwroot.generated.h` is used to store the Web assets in the Arduinos flash memory.

### Reasons
The Nano 33 IoT's hardware is limited
- unable to perform runtime gzip compression
- data takes up a large potion of available RAM

### Web asset handling
| Asset | symbol | handling | gzipped |
|--------------|-----------|-----------------------------------|--------|
| index.html | `index_html` | minified (html-minifier-terser) | ✅ |
| index.js | `index_js` | bundled and minified (esbuild) | ✅ |
| index.css | `index_css` | minified (clean-css) | ✅ |
| favicon.ico | `favicon_ico` | - | ✅ |

### Web asset generation (`generate-assets` script)
- Requires [Node.js + npm](https://nodejs.org/)
- Uses libraries `esbuild`, `clean-css`, and `html-minifier-terser` for minification.
- Gzips assets.
- Usage:
  - Initialize project and install npm dependencies **once**:
    ```bash
    npm install
    ```
  - Regenerate assets **whenever needed**:
    ```bash
    npm run generate-assets
    ```

## Issues
- JSON cache endpoint is slow and often returns corrupt JSON.

## Future
- Add WiFi AccessPoint mode
- Sync SCD30 interval between Arduino and WebApp to allow different update intervals/data timespan.
