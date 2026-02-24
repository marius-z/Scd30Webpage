#pragma once

#include <Arduino.h>
#include <WiFiNINA.h>

struct DebugData {
  int32_t rssi;
  int32_t ram;
  uint32_t uptimeMs;

  void WriteJson(WiFiClient& client) const {
    client.print(F("{\"rssi\":"));
    client.print(rssi);
    client.print(F(",\"ram\":"));
    client.print(ram);
    client.print(F(",\"uptimeMs\":"));
    client.print(uptimeMs);
    client.print(F("}"));
  }

  void WriteBinary(WiFiClient& client) const {
    client.write(reinterpret_cast<const uint8_t*>(&rssi), sizeof(rssi));
    client.write(reinterpret_cast<const uint8_t*>(&ram), sizeof(ram));
    client.write(reinterpret_cast<const uint8_t*>(&uptimeMs), sizeof(uptimeMs));
  }
};