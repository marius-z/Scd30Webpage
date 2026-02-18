// #include <EEPROM.h>
#include <SPI.h>
#include <vector>
#include <WiFiNINA.h>
#include "SparkFun_SCD30_Arduino_Library.h"
#include <unistd.h>

#include "index.html.generated.h"
#include "favicon.ico.generated.h"

#include "../../secrets.h"

#define DEBUG

int freeRam() {
  char stackTop;
  return reinterpret_cast<intptr_t>(&stackTop) - reinterpret_cast<intptr_t>(sbrk(0));
}

const ulong DEBUG_INTERVAL = 5000;
const ulong SCD30_INTERVAL = 15000;
const size_t CO2_CACHE_SIZE = 200;

SCD30 scd30;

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
    Serial.print(F("A4:"));
    Serial.print(digitalRead(A4));
    Serial.print(F(" A5:"));
    Serial.println(digitalRead(A5));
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
      Serial.println(F("WiFi shield not present."));
      delay(1000);
    }
  }

  int wifiStatus = WL_IDLE_STATUS;
  while (wifiStatus != WL_CONNECTED) {
    Serial.print(F("WiFi connecting to SSID: "));
    Serial.print(ssid);
    wifiStatus = WiFi.begin(ssid, pass); //init connection

    for (int i = 0; i < 50; i++) { //wait for connection
      if (wifiStatus == WL_CONNECTED) {
        break;
      } 
      delay(100);
      wifiStatus = WiFi.status();
      if(i%10 == 0) {
        Serial.print(".");
      }
    }
    Serial.println();
  }

  if (wifiStatus == WL_CONNECTED)
  {
      Serial.print(F("Wifi connected. Local IP: "));
      Serial.println(WiFi.localIP().toString());
  }
  else
  {
      Serial.println(F("Wifi connection failed."));
  }
  return wifiStatus == WL_CONNECTED;
}

bool setupScd30() {
    Serial.print(F("Setup SCD30 - "));
    if (!scd30.begin(Wire, false))
    {
        Serial.println(F("Sensor not detected."));
        return false;
    }
    Serial.print(F("Connected. Auto calibration: ")); 
    Serial.println(scd30.getAutoSelfCalibration() ? F("true") : F("false"));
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
    Serial.print(F("Wifi:  LocalIP="));
    Serial.print(WiFi.localIP().toString());
    Serial.print(F(", RSSI="));
    Serial.print(WiFi.RSSI());
    Serial.println(F(" dBm"));
    Serial.print(F("SCD30: CO2="));
    Serial.print(lastCo2);
    Serial.print(F(" ppm, Temperature="));
    Serial.print(lastTemperature);
    Serial.print(F(" °C, Humidity="));
    Serial.print(lastHumidity);
    Serial.println(F(" %"));
    Serial.print(F("RAM:   "));
    Serial.println(freeRam());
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

String createHttpResponse(const String& statusLine, const String& contentType, const String& body, const String& extraHeaders = "");
String createBodyGetData();
String createBodyGetCurrent();
void sendHttpResponse(WiFiClient& client, const String& response);
void sendRootResponse(WiFiClient& client);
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
            Serial.println(requestLine.c_str());
            hasRequestLine = true;
            break;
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

      String response = String();
      if (method == "GET") {
        if (path == "/") {
          sendRootResponse(client);
        } else if (path == "/favicon.ico") {
          sendFaviconResponse(client);
        } else if (path == "/data") {
          response = createHttpResponse("HTTP/1.1 200 OK", "application/json", createBodyGetData());
        } else if (path == "/current") {
          response = createHttpResponse("HTTP/1.1 200 OK", "application/json", createBodyGetCurrent());
        } else {
          response = createHttpResponse("HTTP/1.1 404 Not Found", "text/plain", "Not found");
        }
      } else {
        response = createHttpResponse("HTTP/1.1 405 Method Not Allowed", "text/plain", "Only GET is supported.");
      }
      if (response.length() > 0) {
        sendHttpResponse(client, response);
      }
    }

    delay(1);
    client.stop();
  }
}

String createHttpResponse(const String& statusLine, const String& contentType, const String& body, const String& extraHeaders) {
  String response = String();
  response += statusLine + "\r\n";
  response += "Content-Type: " + contentType + "\r\n";
  response += "Connection: close\r\n";
  if (extraHeaders.length() > 0) {
    response += extraHeaders;
  }
  response += "\r\n";
  response += body;
  return response;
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

void sendHttpResponse(WiFiClient& client, const String& response) {
  for(uint i = 0; i < response.length(); i++) {
    client.write(response[i]);
  }
}

void sendRootResponse(WiFiClient& client) {
  client.print(index_html_header);
  client.write("\r\n");
  client.write(index_html_gz, index_html_gz_len);
}

void sendFaviconResponse(WiFiClient& client) {
  client.print(favicon_ico_header);
  client.write("\r\n");
  client.write(favicon_ico_gz, favicon_ico_gz_len);
}
