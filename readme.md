# SCD30 Webpage

This project is intended to run on an Arduino Nano 33 IoT with a connected SCD30 CO₂ sensor. It continuously reads and caches the values provided by the SCD30 sensor for CO₂, temperature, and humidity. A web server provides access to those readings via a web page and/or web API.

![alt text](doc/example.png)

## Features

- SCD30 sensor
  - CO₂, temperature & humidity
  - 1-day cache with 1 reading every minute (14 KB)
- Web server
  - Serves gzipped wwwroot files
  - Web Api
    - binary enpoints for current/, cache/ and debug/
    - json endpoints for current/ and  cache/(experimental)
  - Web App
    - Continuously requests updates to refresh the display
- Asset pre-build via Python script


## Requirements

- [Arduino IDE or CLI](https://arduino.cc) or [PlatformIO](https://platformio.org/)
- Arduino Nano 33 IoT
- SCD30
- Libraries:
  - arduino:samd@1.8.14 (Nano 33 IoT)
	- arduino-libraries/WiFiNINA@^1.9.1 (Nano 33 IoT Wifi)
  - sparkfun/SparkFun SCD30 Arduino Library@^1.0.20 (SCD30)

## Getting Started

1. Clone this repository.
2. Adjust configuration in `platformio.ini` if needed.
3. Connect device via USB.

## Build, Upload & Serial Monitor
The PlatformIO UI provides buttons.
The PlatformIO CLI commands are:
```bash
platformio run
platformio run --target upload
platformio device monitor
```
If you are not using PlatformIO:
- ensure `generate_web_assets.py` is executed before each build (or whenever needed)



## Web Assets Pre Build Step
`generate_web_assets.py`
- Gzips and minifies wwwroot files.
- Source files: `src/wwwroot/`
- Generated headers: `include/*.generated.h`

## Project Structure
| Directory | Description |
|-----------|-------------|
| `src/` | Firmware source |
| `src/wwwroot/` | Asset source |
| `scripts/generate_web_assets.py` | Asset generation |
| `include/` | Asset headers (generated) |

## ISSUES:
- JSON Cache Enpoint slow

## TODO:
- use terser or another transformer for the pre-build step
- remove PlatformIO dependencies