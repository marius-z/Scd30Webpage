// #include <EEPROM.h>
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

const ulong DEBUG_INTERVAL = 5 * 1000;
const ulong SCD30_INTERVAL = 60 * 1000;
const size_t CO2_CACHE_SIZE = 300; // ~ 300 bytes RAM (usage takes more)

char ssid[] = WIFI_SSID;
char pass[] = WIFI_PASS;
ulong lastDebug = 0;
ulong lastRead = 0;
uint16_t lastCo2 = 0;
float lastTemperature = 0;
float lastHumidity = 0;
uint16_t co2Values[CO2_CACHE_SIZE];
uint16_t co2Index = 0;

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
    DBG_PRINT(F("Connected. Auto calibration: "));
    DBG_PRINTLN(scd30.getAutoSelfCalibration() ? F("true") : F("false"));
    return true;
}

// Loop

void loopScd30();
void loopWebServer();
void loop() {
  loopScd30();
  loopWebServer();
  
  unsigned long tNow = millis();
  if (tNow - lastDebug > DEBUG_INTERVAL) {
    lastDebug = tNow;
    DBG_PRINT(F("Wifi:  LocalIP="));
    DBG_PRINT(WiFi.localIP().toString());
    DBG_PRINT(F(", RSSI="));
    DBG_PRINT(WiFi.RSSI());
    DBG_PRINTLN(F(" dBm"));
    DBG_PRINT(F("SCD30: CO2="));
    DBG_PRINT(lastCo2);
    DBG_PRINT(F(" ppm, Temperature="));
    DBG_PRINT(lastTemperature);
    DBG_PRINT(F(" °C, Humidity="));
    DBG_PRINT(lastHumidity);
    DBG_PRINTLN(F(" %"));
    DBG_PRINT(F("RAM:   "));
    DBG_PRINTLN(freeRam());
  }
}

void loopScd30() {
  if(lastRead == 0 || millis() - lastRead > SCD30_INTERVAL) {
    if (scd30.dataAvailable()) {
      lastRead = millis();
      lastCo2 = scd30.getCO2();
      lastTemperature = scd30.getTemperature();
      lastHumidity = scd30.getHumidity();
      co2Values[co2Index] = lastCo2;
      co2Index = (co2Index + 1) % CO2_CACHE_SIZE;
    }
  }
}

// Web Server

void sendJsonData(WiFiClient& client);
void sendJsonCurrent(WiFiClient& client);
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
        } else if (path == "/data") {
          sendJsonData(client);
        } else if (path == "/current") {
          sendJsonCurrent(client);
        } else {
          sendHttpResponse(client, "HTTP/1.1 404 Not Found", "text/plain", "Not found");
        }
      } else {
        sendHttpResponse(client, "HTTP/1.1 405 Method Not Allowed", "text/plain", "Only GET is supported.");
      }
    }

    delay(1);
    client.stop();
  }
}

void sendJsonHeader(WiFiClient& client) {
  client.println(F("HTTP/1.1 200 OK"));
  client.println(F("Content-Type: application/json"));
  client.println(F("Connection: close"));
  client.println();
}

void sendJsonData(WiFiClient& client) {
  sendJsonHeader(client);

  client.print(F("{\"wifiRssi\":"));
  client.print(WiFi.RSSI());
  client.print(F(",\"freeRam\":"));
  client.print(freeRam());
  client.print(F(",\"co2Values\":["));
  for (uint i = co2Index; i < co2Index + CO2_CACHE_SIZE; i++) {
    client.print(co2Values[i % CO2_CACHE_SIZE]);
    if (i < co2Index + CO2_CACHE_SIZE - 1) {
      client.print(',');
    }
  }
  client.print(F("],\"temperature\":"));
  client.print(lastTemperature);
  client.print(F(",\"humidity\":"));
  client.print(lastHumidity);
  client.print('}');
}

void sendJsonCurrent(WiFiClient& client) {
  sendJsonHeader(client);

  client.print(F("{\"wifiRssi\":"));
  client.print(WiFi.RSSI());
  client.print(F(",\"freeRam\":"));
  client.print(freeRam());
  client.print(F(",\"co2\":"));
  client.print(lastCo2);
  client.print(F(",\"temperature\":"));
  client.print(lastTemperature);
  client.print(F(",\"humidity\":"));
  client.print(lastHumidity);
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
