#pragma once

#include <Arduino.h>

struct WebAsset {
  const __FlashStringHelper* header;
  const uint8_t* content;
  size_t length;
};