#pragma once

#include <Arduino.h>
#include <WiFiNINA.h>

struct Scd30Data {
  uint16_t co2;
  float temp;
  float hum;

  void WriteJson(WiFiClient& client) const {
    client.print(F("{\"co2\":"));
    client.print(co2);
    client.print(F(",\"temp\":"));
    client.print(temp, 1);
    client.print(F(",\"hum\":"));
    client.print(hum, 1);
    client.print(F("}"));
  }

  void WriteBinary(WiFiClient& client) const {
    client.write(reinterpret_cast<const uint8_t*>(&co2), sizeof(co2));
    client.write(reinterpret_cast<const uint8_t*>(&temp), sizeof(temp));
    client.write(reinterpret_cast<const uint8_t*>(&hum), sizeof(hum));
  }
};