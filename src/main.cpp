#include <Arduino.h>
#include <WiFiNINA.h>
#include "SparkFun_SCD30_Arduino_Library.h"
#include <unistd.h>

#include "index.html.generated.h"
#include "index.css.generated.h"
#include "index.js.generated.h"
#include "Scd30Data.js.generated.h"
#include "DebugData.js.generated.h"
#include "favicon.ico.generated.h"
#include "Scd30Data.h"
#include "DebugData.h"

#include "../../secrets.h" // WIFI_SSID & WIFI_PASS

// #define DEBUG
#define DBG_PRINT_ENABLED
#ifdef DEBUG
  #define DBG_PRINT_ENABLED
#endif
#ifdef DBG_PRINT_ENABLED
  #define DBG_PRINT(...) Serial.print(__VA_ARGS__)
  #define DBG_PRINTLN(...) Serial.println(__VA_ARGS__)
#else
  #define DBG_PRINT(...)
  #define DBG_PRINTLN(...)
#endif

int freeRam() {
  char stackTop;
  return reinterpret_cast<intptr_t>(&stackTop) - reinterpret_cast<intptr_t>(sbrk(0));
}

const ulong DEBUG_INTERVAL = 30 * 1000;
const ulong SCD30_INTERVAL = 60 * 1000;
const size_t READING_CACHE_SIZE = 480;

// Data

Scd30Data _lastReading = {0, 0.0f, 0.0f};
Scd30Data _readings[READING_CACHE_SIZE];
size_t _readingsIndex = 0;

// Peripherals

WiFiServer server(80);
SCD30 scd30;

/// Setup

void setupWifi();
void setupScd30();

void setup() {
  Serial.begin(9600);

#ifdef DEBUG
  while (!Serial) delay(100);

  pinMode(A4, INPUT_PULLUP);
  pinMode(A5, INPUT_PULLUP);
  while (digitalRead(A4) == LOW || digitalRead(A5) == LOW)
  {
    DBG_PRINT(F("A4:"));
    DBG_PRINT(digitalRead(A4));
    DBG_PRINT(F(" A5:"));
    DBG_PRINTLN(digitalRead(A5));
    delay(1000);
  }
  pinMode(A4, INPUT);
  pinMode(A5, INPUT);
#endif

  Wire.begin();

  setupWifi();
  setupScd30();

  server.begin();
}

void setupWifi() {
  DBG_PRINTLN(F("Setup WiFi - "));
  int wifiStatus = WiFi.status();
  if (wifiStatus == WL_NO_SHIELD) {
    while (true) {
      DBG_PRINTLN(F("WiFi shield not present."));
      delay(DEBUG_INTERVAL);
    }
  }
  while (wifiStatus != WL_CONNECTED) {
    DBG_PRINT(F("WiFi connecting to SSID: "));
    DBG_PRINT(WIFI_SSID);
    wifiStatus = WiFi.begin(WIFI_SSID, WIFI_PASS); //init connection

    for (int i = 0; i < 50; i++) { //wait for connection
      if (wifiStatus == WL_CONNECTED) {
        break;
      } 
      delay(100);
      wifiStatus = WiFi.status();
      if(i%10 == 0) {
        DBG_PRINT(".");
      }
    }
    DBG_PRINTLN();
  }
  DBG_PRINT(F("WiFi connected. Local IP: "));
  DBG_PRINTLN(WiFi.localIP());
}

void setupScd30() {
    DBG_PRINT(F("Setup SCD30 - "));
    while (!scd30.begin(Wire, false))
    {
        DBG_PRINTLN(F("SCD30 not detected."));
        delay(DEBUG_INTERVAL);
    }
    scd30.setTemperatureOffset(3.0f);

    DBG_PRINT(F("Connected. Auto calibration: "));
    DBG_PRINTLN(scd30.getAutoSelfCalibration() ? F("true") : F("false"));
}

// Loop

void loopScd30();
void loopWebServer();
void loopDebug();

ulong loopNow = 0;
void loop() {
  loopNow = millis();

  loopScd30();
  loopWebServer();
  loopDebug();
}

void loopDebug() {
  static ulong nextDebug = 0;
  if (loopNow >= nextDebug) {
    if(WiFi.status() != WL_CONNECTED) {
      DBG_PRINTLN(F("WiFi connection lost. Attempting to reconnect..."));
      setupWifi();
    }
    nextDebug = loopNow + DEBUG_INTERVAL;
    DBG_PRINT(F("Arduino: "));
    DBG_PRINT(loopNow / 1000);
    DBG_PRINT(F("s, "));
    DBG_PRINT(WiFi.RSSI());
    DBG_PRINT(F("dBm, "));
    DBG_PRINT(freeRam());
    DBG_PRINT(F("byte,  SCD30: "));
    DBG_PRINT(_lastReading.co2);
    DBG_PRINT(F("ppm, "));
    DBG_PRINT(_lastReading.temp);
    DBG_PRINT(F("°C, "));
    DBG_PRINT(_lastReading.hum);
    DBG_PRINTLN(F("%"));
  }
}

void loopScd30() {
  static ulong nextScd30 = 0;
  if (loopNow >= nextScd30) {
    nextScd30 = loopNow + SCD30_INTERVAL;
    if (scd30.dataAvailable()) {
      _readings[_readingsIndex] = _lastReading = {scd30.getCO2(), scd30.getTemperature(), scd30.getHumidity()};
      _readingsIndex = (_readingsIndex + 1) % READING_CACHE_SIZE;
    }
  }
}

// Web Server

void writeBinaryHeader(WiFiClient& client);
void writeBinaryCache(WiFiClient& client);
void writeBinaryCacheCo2(WiFiClient& client);
void writeBinaryCacheTemperature(WiFiClient& client);
void writeBinaryCacheHumidity(WiFiClient& client);
void writeBinaryCurrent(WiFiClient& client);
void writeBinaryCurrentCo2(WiFiClient& client);
void writeBinaryCurrentTemperature(WiFiClient& client);
void writeBinaryCurrentHumidity(WiFiClient& client);
typedef void (*BinaryWriter)(WiFiClient&);
void sendBinary(WiFiClient& client, BinaryWriter method);
void sendBinaryDebug(WiFiClient& client);

void writeJsonHeader(WiFiClient& client);
void writeJsonCache(WiFiClient& client);
void writeJsonCurrent(WiFiClient& client);
typedef void (*JsonWriter)(WiFiClient&);
void sendJson(WiFiClient& client, JsonWriter method);
void sendHttpResponse(WiFiClient& client, const String& statusLine, const String& contentType, const String& body, const String& extraHeaders = "");
void sendGzipResponse(WiFiClient& client, const __FlashStringHelper* header, const uint8_t* content, size_t contentLength);

void loopWebServer() {
  WiFiClient client = server.available();
  if (client) {
    String requestLine = "";
    String currentLine = "";
    bool hasRequestLine = false;

    while (client.connected()) {
      if (client.available()) {
        char requestChar = client.read();

        if (requestChar == '\n') {
          if (currentLine.length() == 0) {
            break;
          }

          if (currentLine.endsWith("\r")) {
            currentLine.remove(currentLine.length() - 1);
          }

          if (!hasRequestLine) {
            requestLine = currentLine;
            DBG_PRINTLN(requestLine);
            hasRequestLine = true;
            break; // Only Request line is needed, rest of the headers are ignored
          }

          currentLine = "";
        } else {
          currentLine += requestChar;
        }
      }
    }

    if (hasRequestLine) {
      int firstSpace = requestLine.indexOf(' ');
      int secondSpace = requestLine.indexOf(' ', firstSpace + 1);

      String method = "";
      String path = "";
      if (firstSpace > 0 && secondSpace > firstSpace) {
        method = requestLine.substring(0, firstSpace);
        path = requestLine.substring(firstSpace + 1, secondSpace);
      }

      if (method == "GET") {
        if (path == "/") {
          sendGzipResponse(client, index_html_header, index_html_gz, index_html_gz_len);
        } else if (path == "/index.css") {
          sendGzipResponse(client, index_css_header, index_css_gz, index_css_gz_len);
        } else if (path == "/index.js") {
          sendGzipResponse(client, index_js_header, index_js_gz, index_js_gz_len);
        } else if (path == "/Scd30Data.js") {
          sendGzipResponse(client, scd30_reading_js_header, scd30_reading_js_gz, scd30_reading_js_gz_len);
        } else if (path == "/DebugData.js") {
          sendGzipResponse(client, debug_info_js_header, debug_info_js_gz, debug_info_js_gz_len);
        } else if (path == "/favicon.ico") {
          sendGzipResponse(client, favicon_ico_header, favicon_ico_gz, favicon_ico_gz_len);
        } else if (path == "/cache" || path == "/cache/") {
          sendBinary(client, writeBinaryCache);
        } else if (path == "/cache/json" || path == "/cache/json/") {
          sendJson(client, writeJsonCache);
        } else if (path == "/cache/co2") {
          sendBinary(client, writeBinaryCacheCo2);
        } else if (path == "/cache/temperature") {
          sendBinary(client, writeBinaryCacheTemperature);
        } else if (path == "/cache/humidity") {
          sendBinary(client, writeBinaryCacheHumidity);
        } else if (path == "/current" || path == "/current/") {
          sendBinary(client, writeBinaryCurrent);
        } else if (path == "/current/json" || path == "/current/json/") {
          sendJson(client, writeJsonCurrent);
        } else if (path == "/current/co2") {
          sendBinary(client, writeBinaryCurrentCo2);
        } else if (path == "/current/temperature") {
          sendBinary(client, writeBinaryCurrentTemperature);
        } else if (path == "/current/humidity") {
          sendBinary(client, writeBinaryCurrentHumidity);
        } else if (path == "/debug" || path == "/debug/") {
          sendBinaryDebug(client);
        } else {
          sendHttpResponse(client, "HTTP/1.1 404 Not Found", "text/plain", "Not found");
        }
      } else {
        sendHttpResponse(client, "HTTP/1.1 405 Method Not Allowed", "text/plain", "Only GET is supported.");
      }
    }

    client.stop();
  }
}

void sendBinary(WiFiClient& client, BinaryWriter method) {
  writeBinaryHeader(client);
  method(client);
}

void sendJson(WiFiClient& client, JsonWriter method) {
  writeJsonHeader(client);
  method(client);
}

void sendBinaryDebug(WiFiClient& client) {
  writeBinaryHeader(client);
  DebugData debugInfo = {WiFi.RSSI(), freeRam(), millis()};
  debugInfo.WriteBinary(client);
}

void writeBinaryHeader(WiFiClient& client) {
  client.println(F("HTTP/1.1 200 OK"));
  client.println(F("Content-Type: application/octet-stream"));
  client.println(F("Connection: close"));
  client.println();
}

void writeJsonHeader(WiFiClient& client) {
  client.println(F("HTTP/1.1 200 OK"));
  client.println(F("Content-Type: application/json"));
  client.println(F("Connection: close"));
  client.println();
}

void writeBinaryCache(WiFiClient& client) {
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    reading.WriteBinary(client);
  }
}

void writeBinaryCacheCo2(WiFiClient& client) {
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    client.write(reinterpret_cast<const uint8_t*>(&reading.co2), sizeof(reading.co2));
  }
}

void writeBinaryCacheTemperature(WiFiClient& client) {
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    client.write(reinterpret_cast<const uint8_t*>(&reading.temp), sizeof(reading.temp));
  }
}

void writeBinaryCacheHumidity(WiFiClient& client) {
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    client.write(reinterpret_cast<const uint8_t*>(&reading.hum), sizeof(reading.hum));
  }
}

void writeBinaryCurrent(WiFiClient& client) {
  _lastReading.WriteBinary(client);
}

void writeJsonCache(WiFiClient& client) {
  client.print("[");
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    if (i > _readingsIndex) {
      client.print(",");
    }
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    reading.WriteJson(client);
  }
  client.print("]");
}

void writeJsonCurrent(WiFiClient& client) {
  _lastReading.WriteJson(client);
}

void writeBinaryCurrentCo2(WiFiClient& client) {
  client.write(reinterpret_cast<const uint8_t*>(&_lastReading.co2), sizeof(_lastReading.co2));
}

void writeBinaryCurrentTemperature(WiFiClient& client) {
  client.write(reinterpret_cast<const uint8_t*>(&_lastReading.temp), sizeof(_lastReading.temp));
}

void writeBinaryCurrentHumidity(WiFiClient& client) {
  client.write(reinterpret_cast<const uint8_t*>(&_lastReading.hum), sizeof(_lastReading.hum));
}

void sendHttpResponse(WiFiClient& client, const String& statusLine, const String& contentType, const String& body, const String& extraHeaders) {
  client.println(statusLine);
  client.print(F("Content-Type: "));
  client.println(contentType);
  client.println(F("Connection: close"));
  if (extraHeaders.length() > 0) {
    client.println(extraHeaders);
  }
  client.println();
  client.print(body);
}

void sendGzipResponse(WiFiClient& client, const __FlashStringHelper* header, const uint8_t* content, size_t contentLength) {
  client.println(header);
  client.write(content, contentLength);
}
