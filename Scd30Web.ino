#include <Arduino.h>
#include <WiFiNINA.h>
#include <SparkFun_SCD30_Arduino_Library.h>
#include <unistd.h>
#include <string.h>

#include "include/Scd30Data.h"
#include "include/DebugData.h"
#include "include/WebAsset.h"
#include "include/wwwroot.generated.h"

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

const size_t WRITE_BUFFER_SIZE = 1024;
const ulong DEBUG_INTERVAL = 30 * 1000; // how often to print debug info
const ulong SCD30_INTERVAL = 60 * 1000; // [*] how often to poll the SCD30 for new data
const size_t READING_CACHE_SIZE = 24*60; // how many readings to keep in memory
// [*] No times stored. Each cached value represents one SCD30_INTERVAL of time, which clients must account for.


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
    // wifiStatus = WiFi.beginAP("CO2", "", 12);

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
void sendBinaryCache(WiFiClient& client);
void sendBinaryCacheCo2(WiFiClient& client);
void sendBinaryCacheTemperature(WiFiClient& client);
void sendBinaryCacheHumidity(WiFiClient& client);
void sendBinaryCurrent(WiFiClient& client);
void sendBinaryCurrentCo2(WiFiClient& client);
void sendBinaryCurrentTemperature(WiFiClient& client);
void sendBinaryCurrentHumidity(WiFiClient& client);
void sendBinaryDebug(WiFiClient& client);

void writeJsonHeader(WiFiClient& client);
void sendJsonCache(WiFiClient& client);
void sendJsonCurrent(WiFiClient& client);

void sendHttpResponse(WiFiClient& client, const String& statusLine, const String& contentType, const String& body, const String& extraHeaders = "");
void sendAsset(WiFiClient& client, const WebAsset& asset);

void loopWebServer() {
  WiFiClient client = server.available();
  if (!client) {
    return;
  }

  const ulong t0 = millis();
  constexpr size_t REQUEST_MAX = 256;
  char request[REQUEST_MAX];
  bool isValidRequest = false;

  if (client.connected() && client.available()) {
      DBG_PRINT(F("Req: "));
    size_t requestLen = client.readBytesUntil('\n', request, REQUEST_MAX - 1);
    if (requestLen > 0) {
      if (requestLen == REQUEST_MAX - 1) {
        isValidRequest = false;
      }
      else {
        if(request[requestLen - 1] == '\r') {
          requestLen--;
        }
        request[requestLen] = '\0';
        isValidRequest = true;
      }
    }

    if (isValidRequest) {
      DBG_PRINT(" ");
      DBG_PRINT(request);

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
            sendAsset(client, index_html);
          } else if (strcmp(path, "/index.css") == 0) {
            sendAsset(client, index_css);
          } else if (strcmp(path, "/index.js") == 0) {
            sendAsset(client, index_js);
          } else if (strcmp(path, "/favicon.ico") == 0) {
            sendAsset(client, favicon_ico);
          } else if (strcmp(path, "/cache") == 0 || strcmp(path, "/cache/") == 0) {
            sendBinaryCache(client);
          } else if (strcmp(path, "/cache/json") == 0 || strcmp(path, "/cache/json/") == 0) {
            sendJsonCache(client);
          } else if (strcmp(path, "/cache/co2") == 0) {
            sendBinaryCacheCo2(client);
          } else if (strcmp(path, "/cache/temperature") == 0) {
            sendBinaryCacheTemperature(client);
          } else if (strcmp(path, "/cache/humidity") == 0) {
            sendBinaryCacheHumidity(client);
          } else if (strcmp(path, "/current") == 0 || strcmp(path, "/current/") == 0) {
            sendBinaryCurrent(client);
          } else if (strcmp(path, "/current/json") == 0 || strcmp(path, "/current/json/") == 0) {
            sendJsonCurrent(client);
          } else if (strcmp(path, "/current/co2") == 0) {
            sendBinaryCurrentCo2(client);
          } else if (strcmp(path, "/current/temperature") == 0) {
            sendBinaryCurrentTemperature(client);
          } else if (strcmp(path, "/current/humidity") == 0) {
            sendBinaryCurrentHumidity(client);
          } else if (strcmp(path, "/debug") == 0 || strcmp(path, "/debug/") == 0) {
            sendBinaryDebug(client);
          } else if (strcmp(path, "/scd30_interval") == 0 || strcmp(path, "/scd30_interval/") == 0) {
            writeBinaryHeader(client);
            client.write(reinterpret_cast<const uint8_t*>(&SCD30_INTERVAL), sizeof(SCD30_INTERVAL));
          } else if (strcmp(path, "/cache_size") == 0 || strcmp(path, "/cache_size/") == 0) {
            writeBinaryHeader(client);
            client.write(reinterpret_cast<const uint8_t*>(&READING_CACHE_SIZE), sizeof(READING_CACHE_SIZE));
          } else {
            sendHttpResponse(client, "HTTP/1.1 404 Not Found", "text/plain", "Not found");
          }
        } else {
          sendHttpResponse(client, "HTTP/1.1 405 Method Not Allowed", "text/plain", "Only GET is supported.");
        }
      } else {
        sendHttpResponse(client, "HTTP/1.1 400 Bad Request", "text/plain", "Invalid request");
      }
    }
  }

  DBG_PRINT(" ");
  DBG_PRINT(millis() - t0);
  DBG_PRINTLN("ms");
  client.stop();
}

/// Json

void writeJsonHeader(WiFiClient& client) {
  constexpr const char PROGMEM header[] =
    "HTTP/1.1 200 OK\r\n"
    "Content-Type: application/json\r\n"
    "Connection: close\r\n"
    "\r\n";

  client.write(reinterpret_cast<const uint8_t*>(header), sizeof(header) - 1);
}

void sendJsonCache(WiFiClient& client) {
  writeJsonHeader(client);
  
  char buffer[WRITE_BUFFER_SIZE];
  size_t bufferOffset = 0;
  
  buffer[bufferOffset++] = '[';
  
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    if (i > _readingsIndex) {
      buffer[bufferOffset++] = ',';
    }
    
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    
    // Format: {"co2":400,"temp":21.5,"hum":45.3}
    // Worst case: ~50 bytes per reading
    char readingJson[64];
    int len = snprintf(readingJson, sizeof(readingJson), 
                       "{\"co2\":%u,\"temp\":%.1f,\"hum\":%.1f}", 
                       reading.co2, reading.temp, reading.hum);
    
    // Write buffer if adding this reading would overflow
    if (bufferOffset + len >= sizeof(buffer)) {
      client.write(reinterpret_cast<const uint8_t*>(buffer), bufferOffset);
      bufferOffset = 0;
    }
    
    memcpy(buffer + bufferOffset, readingJson, len);
    bufferOffset += len;
  }
  
  buffer[bufferOffset++] = ']';
  
  // Write remaining data
  if (bufferOffset > 0) {
    client.write(reinterpret_cast<const uint8_t*>(buffer), bufferOffset);
  }
  client.write('\r');
  client.write('\n');
}

void sendJsonCurrent(WiFiClient& client) {
  writeJsonHeader(client);
  _lastReading.WriteJson(client);
  client.write('\r');
  client.write('\n');
}

/// Binary

void writeBinaryHeader(WiFiClient& client) {
  constexpr const char PROGMEM header[] =
    "HTTP/1.1 200 OK\r\n"
    "Content-Type: application/octet-stream\r\n"
    "Connection: close\r\n"
    "\r\n";

  client.write(reinterpret_cast<const uint8_t*>(header), sizeof(header) - 1);
}

void sendBinaryDebug(WiFiClient& client) {
  writeBinaryHeader(client);
  DebugData debugInfo = {WiFi.RSSI(), freeRam(), millis()};
  debugInfo.WriteBinary(client);
}

void sendBinaryCache(WiFiClient& client) {
  writeBinaryHeader(client);

  const size_t readingSize = sizeof(Scd30Data::co2) + sizeof(Scd30Data::temp) + sizeof(Scd30Data::hum);
  const size_t readingsPerBuffer = WRITE_BUFFER_SIZE / readingSize;
  uint8_t buffer[readingsPerBuffer * readingSize];
  size_t bufferOffset = 0;

  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    
    memcpy(buffer + bufferOffset, &reading.co2, sizeof(reading.co2));
    bufferOffset += sizeof(reading.co2);
    memcpy(buffer + bufferOffset, &reading.temp, sizeof(reading.temp));
    bufferOffset += sizeof(reading.temp);
    memcpy(buffer + bufferOffset, &reading.hum, sizeof(reading.hum));
    bufferOffset += sizeof(reading.hum);

    // Write when buffer is full
    if (bufferOffset >= sizeof(buffer)) {
      client.write(buffer, bufferOffset);
      bufferOffset = 0;
    }
  }

  // Write any remaining data
  if (bufferOffset > 0) {
    client.write(buffer, bufferOffset);
  }
}

void sendBinaryCacheCo2(WiFiClient& client) {
  writeBinaryHeader(client);
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    client.write(reinterpret_cast<const uint8_t*>(&reading.co2), sizeof(reading.co2));
  }
}

void sendBinaryCacheTemperature(WiFiClient& client) {
  writeBinaryHeader(client);
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    client.write(reinterpret_cast<const uint8_t*>(&reading.temp), sizeof(reading.temp));
  }
}

void sendBinaryCacheHumidity(WiFiClient& client) {
  writeBinaryHeader(client);
  for (size_t i = _readingsIndex; i < _readingsIndex + READING_CACHE_SIZE; i++) {
    const Scd30Data& reading = _readings[i % READING_CACHE_SIZE];
    client.write(reinterpret_cast<const uint8_t*>(&reading.hum), sizeof(reading.hum));
  }
}

void sendBinaryCurrent(WiFiClient& client) {
  writeBinaryHeader(client);
  _lastReading.WriteBinary(client);
}

void sendBinaryCurrentCo2(WiFiClient& client) {
  writeBinaryHeader(client);
  client.write(reinterpret_cast<const uint8_t*>(&_lastReading.co2), sizeof(_lastReading.co2));
}

void sendBinaryCurrentTemperature(WiFiClient& client) {
  writeBinaryHeader(client);
  client.write(reinterpret_cast<const uint8_t*>(&_lastReading.temp), sizeof(_lastReading.temp));
}

void sendBinaryCurrentHumidity(WiFiClient& client) {
  writeBinaryHeader(client);
  client.write(reinterpret_cast<const uint8_t*>(&_lastReading.hum), sizeof(_lastReading.hum));
}

/// HTTP & Assets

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

void sendAsset(WiFiClient& client, const WebAsset& asset) {
  client.print(asset.header);

  //client.write(asset.content, asset.length);
  //instead write in chunks to avoid files getting corrupted due bufffer and RAM limitations
  size_t offset = 0;
  while (offset < asset.length) {
    size_t chunkSize = asset.length - offset;
    if (chunkSize > WRITE_BUFFER_SIZE) {
      chunkSize = WRITE_BUFFER_SIZE;
    }

    const size_t written = client.write(asset.content + offset, chunkSize);
    if (written == 0) {
      break;
    }
    offset += written;
  }
}
