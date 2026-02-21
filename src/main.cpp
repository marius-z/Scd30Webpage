#include <SPI.h>
#include <vector>
#include <WiFiNINA.h>
#include "SparkFun_SCD30_Arduino_Library.h"
#include <unistd.h>

#include "index.html.generated.h"
#include "index.css.generated.h"
#include "index.js.generated.h"
#include "favicon.ico.generated.h"

#include "../../secrets.h"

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

static void writeFloat(WiFiClient& client, float value) {
  float rounded = roundf(value * 10.0f) / 10.0f;
  long integerPart = static_cast<long>(rounded);
  if (rounded == static_cast<float>(integerPart)) {
    client.print(integerPart);
  } else {
    client.print(rounded, 1);
  }
}

struct Scd30Reading {
  uint16_t co2;
  float temp;
  float hum;
  public:
    void WriteJson(WiFiClient& client) const {
      client.print("{\"co2\":");
      client.print(co2);
      client.print(",\"temp\":");
      writeFloat(client, temp);
      client.print(",\"hum\":");
      writeFloat(client, hum);
      client.print("}");
    }
};

const ulong DEBUG_INTERVAL = 30 * 1000;
const ulong SCD30_INTERVAL = 60 * 1000;
const size_t READING_CACHE_SIZE = 300;

char ssid[] = WIFI_SSID;
char pass[] = WIFI_PASS;
ulong lastRead = 0;
uint16_t lastCo2 = 0;
float lastTemperature = 0;
float lastHumidity = 0;
Scd30Reading readings[READING_CACHE_SIZE];
size_t readingIndex = 0;

WiFiServer server(80);
SCD30 scd30;

/// Setup

bool setupWifi();
bool setupScd30();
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

bool setupWifi() {
  if (WiFi.status() == WL_NO_SHIELD) {
    while (true) {
      DBG_PRINTLN(F("WiFi shield not present."));
      delay(DEBUG_INTERVAL);
    }
  }

  int wifiStatus = WL_IDLE_STATUS;
  while (wifiStatus != WL_CONNECTED) {
    DBG_PRINT(F("WiFi connecting to SSID: "));
    DBG_PRINT(ssid);
    wifiStatus = WiFi.begin(ssid, pass); //init connection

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

  if (wifiStatus == WL_CONNECTED)
  {
      DBG_PRINT(F("Wifi connected. Local IP: "));
      DBG_PRINTLN(WiFi.localIP().toString());
  }
  else
  {
      DBG_PRINTLN(F("Wifi connection failed."));
  }
  return wifiStatus == WL_CONNECTED;
}

bool setupScd30() {
    DBG_PRINT(F("Setup SCD30 - "));
    while (!scd30.begin(Wire, false))
    {
        DBG_PRINTLN(F("SCD30 not detected."));
        delay(DEBUG_INTERVAL);
    }
    scd30.setTemperatureOffset(3.0f);

    DBG_PRINT(F("Connected. Auto calibration: "));
    DBG_PRINTLN(scd30.getAutoSelfCalibration() ? F("true") : F("false"));
    return true;
}

// Loop

ulong loopNow = 0;
ulong nextDebug = 0;
void loopScd30();
void loopWebServer();
void loop() {
  loopNow = millis();
  loopScd30();
  loopWebServer();
  
  if (loopNow >= nextDebug) {
    if(WiFi.status() != WL_CONNECTED) {
      DBG_PRINTLN(F("WiFi connection lost. Attempting to reconnect..."));
      setupWifi();
    }
    nextDebug = loopNow + DEBUG_INTERVAL;
    DBG_PRINT(F("Wifi: "));
    DBG_PRINT(WiFi.localIP().toString());
    DBG_PRINT(F(", "));
    DBG_PRINT(WiFi.RSSI());
    DBG_PRINT(F(" dBm, RAM: "));
    DBG_PRINT(freeRam());
    DBG_PRINT(F(", SCD30: "));
    DBG_PRINT(lastCo2);
    DBG_PRINT(F(" ppm, "));
    DBG_PRINT(lastTemperature);
    DBG_PRINT(F(" °C, "));
    DBG_PRINT(lastHumidity);
    DBG_PRINTLN(F(" %"));
  }
}

ulong nextScd30 = 0;
void loopScd30() {
  if (loopNow >= nextScd30) {
    nextScd30 = loopNow + SCD30_INTERVAL;
    if (scd30.dataAvailable()) {
      lastRead = loopNow;
      lastCo2 = scd30.getCO2();
      lastTemperature = scd30.getTemperature();
      lastHumidity = scd30.getHumidity();

      Scd30Reading reading = {lastCo2, lastTemperature, lastHumidity};
      readings[readingIndex] = reading;
      readingIndex = (readingIndex + 1) % READING_CACHE_SIZE;
    }
  }
}

// Web Server

void writeJsonHeader(WiFiClient& client);
void writeJsonData(WiFiClient& client);
void writeJsonCurrent(WiFiClient& client);
void writeJsonCacheAll(WiFiClient& client);
void writeJsonCacheCo2(WiFiClient& client);
void writeJsonCacheTemperature(WiFiClient& client);
void writeJsonCacheHumidity(WiFiClient& client);
void writeJsonCurrentCo2(WiFiClient& client);
void writeJsonCurrentTemperature(WiFiClient& client);
void writeJsonCurrentHumidity(WiFiClient& client);

typedef void (*JsonSender)(WiFiClient&);
void sendJson(WiFiClient& client, JsonSender method);
void sendJsonDebug(WiFiClient& client);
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
            DBG_PRINTLN(requestLine.c_str());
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
        } else if (path == "/favicon.ico") {
          sendGzipResponse(client, favicon_ico_header, favicon_ico_gz, favicon_ico_gz_len);
        } else if (path == "/cache" || path == "/cache/") {
          sendJson(client, writeJsonCacheAll);
        } else if (path == "/cache/co2") {
          sendJson(client, writeJsonCacheCo2);
        } else if (path == "/cache/temperature") {
          sendJson(client, writeJsonCacheTemperature);
        } else if (path == "/cache/humidity") {
          sendJson(client, writeJsonCacheHumidity);
        } else if (path == "/current" || path == "/current/") {
          sendJson(client, writeJsonCurrent);
        } else if (path == "/current/co2") {
          sendJson(client, writeJsonCurrentCo2);
        } else if (path == "/current/temperature") {
          sendJson(client, writeJsonCurrentTemperature);
        } else if (path == "/current/humidity") {
          sendJson(client, writeJsonCurrentHumidity);
        } else if (path == "/debug" || path == "/debug/") {
          sendJsonDebug(client);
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

void sendJson(WiFiClient& client, JsonSender method) {
  writeJsonHeader(client);
  method(client);
}

void sendJsonDebug(WiFiClient& client) {
  writeJsonHeader(client);
  client.print(F("{\"rssi\":"));
  client.print(WiFi.RSSI());
  client.print(F(",\"ram\":"));
  client.print(freeRam());
  client.print('}');
}

void writeJsonHeader(WiFiClient& client) {
  client.println(F("HTTP/1.1 200 OK"));
  client.println(F("Content-Type: application/json"));
  client.println(F("Connection: close"));
  client.println();
}

void writeJsonCacheAll(WiFiClient& client) {
  client.print('[');
  for (size_t i = readingIndex; i < readingIndex + READING_CACHE_SIZE; i++) {
    const Scd30Reading& reading = readings[i % READING_CACHE_SIZE];
    reading.WriteJson(client);
    if (i + 1 < readingIndex + READING_CACHE_SIZE) {
      client.print(',');
    }
  }
  client.print(']');
}

void writeJsonCacheCo2(WiFiClient& client) {
  client.print('[');
  for (size_t i = readingIndex; i < readingIndex + READING_CACHE_SIZE; i++) {
    const Scd30Reading& reading = readings[i % READING_CACHE_SIZE];
    client.print(reading.co2, 1);
    if (i + 1 < readingIndex + READING_CACHE_SIZE) {
      client.print(',');
    }
  }
  client.print(']');
}

void writeJsonCacheTemperature(WiFiClient& client) {
  client.print('[');
  for (size_t i = readingIndex; i < readingIndex + READING_CACHE_SIZE; i++) {
    const Scd30Reading& reading = readings[i % READING_CACHE_SIZE];
    writeFloat(client, reading.temp);
    if (i + 1 < readingIndex + READING_CACHE_SIZE) {
      client.print(',');
    }
  }
  client.print(']');
}

void writeJsonCacheHumidity(WiFiClient& client) {
  client.print('[');
  for (size_t i = readingIndex; i < readingIndex + READING_CACHE_SIZE; i++) {
    const Scd30Reading& reading = readings[i % READING_CACHE_SIZE];
    writeFloat(client, reading.hum);
    if (i + 1 < readingIndex + READING_CACHE_SIZE) {
      client.print(',');
    }
  }
  client.print(']');
}

void writeJsonCurrent(WiFiClient& client) {
  readings[(readingIndex + READING_CACHE_SIZE - 1) % READING_CACHE_SIZE]
    .WriteJson(client);
}

void writeJsonCurrentCo2(WiFiClient& client) {
  client.print(F("{\"co2\":"));
  client.print(lastCo2);
  client.print('}');
}

void writeJsonCurrentTemperature(WiFiClient& client) {
  client.print(F("{\"temperature\":"));
  writeFloat(client, lastTemperature);
  client.print('}');
}

void writeJsonCurrentHumidity(WiFiClient& client) {
  client.print(F("{\"humidity\":"));
  writeFloat(client, lastHumidity);
  client.print('}');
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
