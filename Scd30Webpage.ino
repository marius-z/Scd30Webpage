#include <Arduino.h>
#include <WiFiNINA.h>
#include <SparkFun_SCD30_Arduino_Library.h>
#include <unistd.h>
#include <string.h>

#include "include/index.html.generated.h"
#include "include/index.css.generated.h"
#include "include/index.js.generated.h"
#include "include/Scd30Data.js.generated.h"
#include "include/DebugData.js.generated.h"
#include "include/favicon.ico.generated.h"

#include "include/Scd30Data.h"
#include "include/DebugData.h"

#include "secrets.h" // WIFI_SSID & WIFI_PASS

// static const char WIFI_SSID[] = "wifi-ssid";
// static const char WIFI_PASS[] = "wifi-password";

// #define DEBUG
// #define DEBUG_WAIT_FOR_SERIAL
#define DBG_PRINT_ENABLED
#ifdef DEBUG
  #define DBG_PRINT_ENABLED
  #define DEBUG_WAIT_FOR_SERIAL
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
const size_t READING_CACHE_SIZE = 24*60;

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

#ifdef DEBUG_WAIT_FOR_SERIAL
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
  if (!client) {
    return;
  }

  constexpr size_t REQUEST_MAX = 256;
  char request[REQUEST_MAX];
  size_t requestLen = 0;
  bool isValidRequest = false;

  while (client.connected()) {
    if (!client.available()) {
      continue;
    }

    char c = static_cast<char>(client.read());
    if (c == '\r') {
      continue;
    }
    else if (c == '\n' || c == '\0') {
      request[requestLen] = '\0';
      isValidRequest = (requestLen > 0);
      break;
    }

    if (requestLen < (REQUEST_MAX - 1)) {
      request[requestLen] = c;
      requestLen++;
    }
    else if(requestLen == (REQUEST_MAX - 1)) {
      request[requestLen] = '\0';
      isValidRequest = false;
      break;
    }
  }

  if (isValidRequest) {
    DBG_PRINTLN(request);

    char* method = request;
    char* firstSpace = strchr(request, ' ');
    char* path = nullptr;

    if (firstSpace != nullptr) {
      *firstSpace = '\0';
      path = firstSpace + 1;

      char* secondSpace = strchr(path, ' ');
      if (secondSpace != nullptr) {
        *secondSpace = '\0';
      }
    }

    if (path != nullptr) {
      if (strcmp(method, "GET") == 0) {
        if (strcmp(path, "/") == 0) {
          sendGzipResponse(client, index_html_header, index_html_gz, index_html_gz_len);
        } else if (strcmp(path, "/index.css") == 0) {
          sendGzipResponse(client, index_css_header, index_css_gz, index_css_gz_len);
        } else if (strcmp(path, "/index.js") == 0) {
          sendGzipResponse(client, index_js_header, index_js_gz, index_js_gz_len);
        } else if (strcmp(path, "/Scd30Data.js") == 0) {
          sendGzipResponse(client, scd30_reading_js_header, scd30_reading_js_gz, scd30_reading_js_gz_len);
        } else if (strcmp(path, "/DebugData.js") == 0) {
          sendGzipResponse(client, debug_info_js_header, debug_info_js_gz, debug_info_js_gz_len);
        } else if (strcmp(path, "/favicon.ico") == 0) {
          sendGzipResponse(client, favicon_ico_header, favicon_ico_gz, favicon_ico_gz_len);
        } else if (strcmp(path, "/cache") == 0 || strcmp(path, "/cache/") == 0) {
          sendBinary(client, writeBinaryCache);
        } else if (strcmp(path, "/cache/json") == 0 || strcmp(path, "/cache/json/") == 0) {
          sendJson(client, writeJsonCache);
        } else if (strcmp(path, "/cache/co2") == 0) {
          sendBinary(client, writeBinaryCacheCo2);
        } else if (strcmp(path, "/cache/temperature") == 0) {
          sendBinary(client, writeBinaryCacheTemperature);
        } else if (strcmp(path, "/cache/humidity") == 0) {
          sendBinary(client, writeBinaryCacheHumidity);
        } else if (strcmp(path, "/current") == 0 || strcmp(path, "/current/") == 0) {
          sendBinary(client, writeBinaryCurrent);
        } else if (strcmp(path, "/current/json") == 0 || strcmp(path, "/current/json/") == 0) {
          sendJson(client, writeJsonCurrent);
        } else if (strcmp(path, "/current/co2") == 0) {
          sendBinary(client, writeBinaryCurrentCo2);
        } else if (strcmp(path, "/current/temperature") == 0) {
          sendBinary(client, writeBinaryCurrentTemperature);
        } else if (strcmp(path, "/current/humidity") == 0) {
          sendBinary(client, writeBinaryCurrentHumidity);
        } else if (strcmp(path, "/debug") == 0 || strcmp(path, "/debug/") == 0) {
          sendBinaryDebug(client);
        } else {
          sendHttpResponse(client, "HTTP/1.1 404 Not Found", "text/plain", "Not found");
        }
      } else {
        sendHttpResponse(client, "HTTP/1.1 405 Method Not Allowed", "text/plain", "Only GET is supported.");
      }
    }
  }

  client.stop();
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
  //client.write(content, contentLength);
  //instead write in chunks to avoid files getting corrupted
  constexpr size_t WRITE_CHUNK_SIZE = 512;
  size_t offset = 0;
  while (offset < contentLength) {
    size_t chunkSize = contentLength - offset;
    if (chunkSize > WRITE_CHUNK_SIZE) {
      chunkSize = WRITE_CHUNK_SIZE;
    }

    const size_t written = client.write(content + offset, chunkSize);
    if (written == 0) {
      break;
    }
    offset += written;
  }
}
