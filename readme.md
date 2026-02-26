# SCD30 Webpage

This project is intended to run on an Arduino Nano 33 IoT with a connected SCD30 CO₂ sensor. It continuously reads and caches the values for CO₂, temperature, and humidity provided by the SCD30 sensor. A web server provides access to those readings via a web page and/or web API.

![alt text](doc/example.png)


## Features

- Arduino Nano 33 IoT
  - 48MHz, Flash 256KB, SRAM 32KB
  - no EEPROM so data needs to be stored in RAM or Flash.
- SCD30 sensor
  - CO₂, temperature & humidity readings (10 B)
  - 1-day cache with 1 reading every minute (14.4 KB)
  - ~ 45% of RAM (no EEPROM, too volatile for Flash)
- Web server
  - Serves Web Api
    - binary enpoints for current/, cache/ and debug/
    - json endpoints for current/ and cache/(experimental)
  - Serves Web App as minfied and gzipped wwwroot files from Flash
    - Continuously requests updates to refresh the display
    - Chart displaying CO₂ and temperature

## Requirements

- [Arduino IDE or CLI](https://arduino.cc) or [PlatformIO](https://platformio.org/)
- Arduino Nano 33 IoT
- SCD30
- Libraries:
  - arduino:samd@1.8.14 (Nano 33 IoT)
  - arduino-libraries/WiFiNINA@^1.9.1 (Nano 33 IoT Wifi)
  - sparkfun/SparkFun SCD30 Arduino Library@^1.0.20 (SCD30)

Regenerating assets needs:
- [Node.js + npm](https://nodejs.org/) (web asset generation)

## Getting Started

1. Clone this repository.
2. Connect device via USB.
3. Open IDE 
4. Ensure WIFI_SSID and WIFI_PASS are correct.
5. Upload Firmware
6. Navigate to http://<arduino_ip>


## Web Assets Pre Build Step
**Regenerate headers in include/ by using**
`npm run generate-assets`
- Minifies HTML, CSS and JavaScript.
- Gzips all web assets and generates C++ headers.
- Source files: `wwwroot/`

`python3 scripts/generate_web_assets.py`
- Less powerfull minification

## Project Structure
| Directory | Description |
|-----------|-------------|
| `Scd30Webpage.ino` | Firmware source |
| `wwwroot/` | Asset source |
| `scripts/generate_web_assets.mjs` | Asset generation |
| `include/` | Asset headers (generated) |

## ISSUES:
- JSON Cache Enpoint slow

## TODO:
- remove PlatformIO dependencies