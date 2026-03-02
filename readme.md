# SCD30 Webpage

This project is intended to run on an Arduino Nano 33 IoT with a connected SCD30 CO₂ sensor.  
It continuously reads and caches the values for CO₂, temperature, and humidity provided by the SCD30 sensor.  
A web server provides access to those readings via a web page and/or web API.

![alt text](doc/example.png)

## Hardware

- Arduino Nano 33 IoT
  - 48MHz, Flash 256KB, SRAM 32KB
  - no EEPROM so data needs to be stored in RAM or Flash.
- SCD30 sensor
  - CO₂, temperature & humidity (10 B) readings every 2 seconds

## Features
- 1-day cache with 1 reading every minute (14.4 KB)
  - takes ~ 45% of RAM (no EEPROM, too volatile for Flash)
- WebServer
  - binary and json(experimental) enpoints for /current, /cache and /debug
  - serves static gzipped wwwroot files
- WebApp
  - retrieves CO2 cache then continuously requests updates to refresh the display
  - displays Chart showing CO₂ and temperature
  - displays Debug & API info

## Performance
  ![alt text](doc/net.png)

## Requirements

- Arduino Nano 33 IoT
- SCD30
- [Arduino IDE or CLI](https://arduino.cc) or [PlatformIO](https://platformio.org/)
- Libraries:
  - arduino:samd@1.8.14 (Nano 33 IoT)
  - arduino-libraries/WiFiNINA@^2.0.1 (Nano 33 IoT Wifi)
  - sparkfun/SparkFun SCD30 Arduino Library@^1.0.20 (SCD30)

Regenerating wwwroot assets needs:
- [Node.js + npm](https://nodejs.org/) (web asset generation)

## Getting Started

1. Clone this repository.
2. Connect device via USB.
3. Ensure WIFI_SSID, WIFI_PASS and your IDE/libraries are correctly set up.
4. Upload Firmware
5. Navigate to http://<arduino_ip>


## Web Assets Handling
The Nano 33 IoT's hardware is limited and not capable of handling runtime gz compression.  

- Needs [Node.js + npm](https://nodejs.org/) installed.   
- Uses esbuild, clean-css and html-minifier-terser for minification
- Minifies and gzips assets from `wwwroot/`
- Generates `include/wwwroot.generated.h` from compressed assets
  ```cpp
  struct WebAsset {
    const __FlashStringHelper* header;
    const uint16_t length; 
    const uint8_t* content; 
  };
  ```

### How to
- Install npm depenencies once  
`npm install`  
- **Regenerate assets with**  
`npm run generate-assets`

## Project Structure
| Directory | Description |
|-----------|-------------|
| `Scd30Webpage.ino` | Firmware source |
| `scripts/` | npm scripts (generate-assets & debug-server)|
| `wwwroot/` | Asset source |
| `include/` | C++ and Asset headers (generated) |

## ISSUES:
- JSON Cache Enpoint slow and often returns corrupt json

## Future
- 2nd mode providing a reading every 2 s (SCD30 interval) 