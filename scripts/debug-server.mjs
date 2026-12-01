import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3000;

// Serve static files from wwwroot
app.use(express.static(path.join(__dirname, '../wwwroot')));

/**
 * Generate realistic mock SCD30 reading
 * @returns {Object} {co2: uint16, temp: float, humidity: float}
 */
function generateScd30Reading() {
  const co2 = Math.floor(Math.random() * 3000) + 400; // 400-2900 ppm
  const temp = Math.random() * 10 + 10; // 10-30°C
  const humidity = Math.random() * 20 + 40; // 40-60%
  return { co2, temp, humidity };
}

/**
 * Encode Scd30Data to binary buffer (10 bytes, little-endian)
 * @param {Object} reading - {co2, temp, humidity}
 * @returns {Buffer}
 */
function encodeScd30(reading) {
  const buffer = Buffer.alloc(10);
  buffer.writeUInt16LE(reading.co2, 0); // bytes 0-1: CO2
  buffer.writeFloatLE(reading.temp, 2); // bytes 2-5: temperature
  buffer.writeFloatLE(reading.humidity, 6); // bytes 6-9: humidity
  return buffer;
}

/**
 * Encode DebugData to binary buffer (12 bytes, little-endian)
 * @returns {Buffer}
 */
function encodeDebugData() {
  const buffer = Buffer.alloc(12);
  const rssi = Math.floor(Math.random() * 40) - 80; // -80 to -40 dBm
  const ram = 102400; // ~100KB free RAM
  const uptime = Math.floor(Math.random() * 3600) + 300000; // 5min to ~1 hour in ms
  
  buffer.writeInt32LE(rssi, 0); // bytes 0-3: RSSI
  buffer.writeInt32LE(ram, 4); // bytes 4-7: free RAM
  buffer.writeUInt32LE(uptime, 8); // bytes 8-11: uptime
  return buffer;
}

/**
 * GET /cache
 * Returns array of cached SCD30 readings (1440 entries = 24 hours @ 1/min)
 */
app.get('/cache', (req, res) => {
  const buffer = Buffer.alloc(1440 * 10); // 1440 readings × 10 bytes
  
  for (let i = 0; i < 1440; i++) {
    const reading = generateScd30Reading();
    const readingBuffer = encodeScd30(reading);
    readingBuffer.copy(buffer, i * 10);
  }
  
  res.setHeader('Content-Type', 'application/octet-stream');
  res.send(buffer);
});

/**
 * GET /current
 * Returns latest SCD30 reading
 */
app.get('/current', (req, res) => {
  const reading = generateScd30Reading();
  const buffer = encodeScd30(reading);
  
  res.setHeader('Content-Type', 'application/octet-stream');
  res.send(buffer);
});

/**
 * GET /debug
 * Returns debug data (WiFi RSSI, free RAM, uptime)
 */
app.get('/debug', (req, res) => {
  const buffer = encodeDebugData();
  
  res.setHeader('Content-Type', 'application/octet-stream');
  res.send(buffer);
});

// Start server
app.listen(PORT, () => {
  console.log(`🌐 Debug server running at http://localhost:${PORT}`);
  console.log(`📁 Serving static files from: wwwroot/`);
  console.log(`🔌 Endpoints:`);
  console.log(`   GET /cache  - Cached readings (1440 entries, 14.4KB)`);
  console.log(`   GET /current - Latest reading (10 bytes)`);
  console.log(`   GET /debug   - Debug info (12 bytes)`);
  console.log(`\n✨ Open http://localhost:${PORT} in your browser`);
});
