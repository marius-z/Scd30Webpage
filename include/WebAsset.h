#pragma once

#include <Arduino.h>

struct WebAsset {
  const __FlashStringHelper* header;
  const uint16_t length;
  const uint8_t* content;
};