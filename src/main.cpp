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
uint lastCo2 = 0;
uint lastTemperature = 0;
uint lastHumidity = 0;
uint co2Values[CO2_CACHE_SIZE];
uint co2Index = 0;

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
      delay(1000);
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
    if (!scd30.begin(Wire, false))
    {
        DBG_PRINTLN(F("Sensor not detected."));
        return false;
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

String createBodyGetData();
String createBodyGetCurrent();
void sendHttpResponse(WiFiClient& client, const String& statusLine, const String& contentType, const String& body, const String& extraHeaders = "");
void sendRootResponse(WiFiClient& client);
void sendIndexCssResponse(WiFiClient& client);
void sendIndexJsResponse(WiFiClient& client);
void sendFaviconResponse(WiFiClient& client);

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
          sendRootResponse(client);
        } else if (path == "/index.css") {
          sendIndexCssResponse(client);
        } else if (path == "/index.js") {
          sendIndexJsResponse(client);
        } else if (path == "/favicon.ico") {
          sendFaviconResponse(client);
        } else if (path == "/data") {
          sendHttpResponse(client, "HTTP/1.1 200 OK", "application/json", createBodyGetData());
        } else if (path == "/current") {
          sendHttpResponse(client, "HTTP/1.1 200 OK", "application/json", createBodyGetCurrent());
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

String createBodyGetData() {
  String jsonData = String();
  for (uint i = co2Index; i < co2Index + CO2_CACHE_SIZE; i++) {
    jsonData += String(co2Values[i % CO2_CACHE_SIZE]);
    if (i < co2Index + CO2_CACHE_SIZE - 1) {
      jsonData += ",";
    }
  }
  return "{\"wifiRssi\":"+ String(WiFi.RSSI()) +",\"freeRam\":" + String(freeRam()) + ",\"co2Values\":[" + jsonData + "], \"temperature\":" + String(lastTemperature) + ",\"humidity\":" + String(lastHumidity) + "}";
}

String createBodyGetCurrent() {
  return "{\"wifiRssi\":" + String(WiFi.RSSI()) + ",\"freeRam\":" + String(freeRam()) + ",\"co2\":" + String(lastCo2) + ",\"temperature\":" + String(lastTemperature) + ",\"humidity\":" + String(lastHumidity) + "}";
}

void sendHttpResponse(WiFiClient& client, const String& statusLine, const String& contentType, const String& body, const String& extraHeaders) {
  String response = String();
  response += statusLine + "\r\n";
  response += "Content-Type: " + contentType + "\r\n";
  response += "Connection: close\r\n";
  if (extraHeaders.length() > 0) {
    response += extraHeaders;
  }
  client.println(response);
  client.print(body);
}

void sendRootResponse(WiFiClient& client) {
  client.println(index_html_header);
  client.write(index_html_gz, index_html_gz_len);
}

void sendIndexCssResponse(WiFiClient& client) {
  client.println(index_css_header);
  client.write(index_css_gz, index_css_gz_len);
}

void sendIndexJsResponse(WiFiClient& client) {
  client.println(index_js_header);
  client.write(index_js_gz, index_js_gz_len);
}

void sendFaviconResponse(WiFiClient& client) {
  client.println(favicon_ico_header);
  client.write(favicon_ico_gz, favicon_ico_gz_len);
}
