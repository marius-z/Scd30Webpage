import { Scd30Data } from '/Scd30Data.js';
import { DebugData } from '/DebugData.js';

const UPDATE_INTERVAL = 60 * 1000;
const MAX_CACHED_VALUES = 24 * 60;
const readingsCache = [];
let alertData = null;
let alertDebug = null;
let lastDebugDate = new Date();

function setAlertData(message) {
  alertData.textContent = formatAlertMessage(message);
}

function setAlertDebug(message) {
  alertDebug.textContent = formatAlertMessage(message);
}

async function initialize() {
  const cachedReadings = await fetchCache();
  if (cachedReadings !== null) {
    readingsCache.push(...cachedReadings.slice(-MAX_CACHED_VALUES));
  }
  updateTable();
  updateChart();

  const debugData = await fetchDebug();
  if (debugData !== null) {
    updateDebug(debugData);
  }
}

async function update() {
  const data = await fetchCurrent();
  if (data !== null) {
    updateTable();
    updateChart();
  }

  const debugData = await fetchDebug();
  if (debugData !== null) {
    updateDebug(debugData);
  }
}

async function fetchCache() {
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort(), 20 * 1000);

  try {
    const response = await fetch('/cache/', { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const responseData = await response.arrayBuffer();
    const fetchedReadings = Scd30Data.decodeMany(responseData);
    return fetchedReadings;
  }
  catch (error) {
    if (error) {
      if (error.name === 'AbortError') {
        setAlertData('Update timeout.');
      }
      else {
        setAlertData('Update failed: ' + error);
      }
    } else {
      setAlertData('Update failed.');
    }
    console.error('Error fetching data:', error);
  }
  finally {
    clearTimeout(timeoutId);
  }
  return null;
}

async function fetchCurrent() {
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort(), 10 * 1000);

  try {
    const response = await fetch('/current/', { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const responseData = await response.arrayBuffer();
    const currentReading = Scd30Data.decodeMany(responseData)[0] || null;
    if (currentReading !== null) {
      readingsCache.push(currentReading);
      if (readingsCache.length > MAX_CACHED_VALUES) {
        readingsCache.shift();
      }
    }
    return currentReading;
  }
  catch (error) {
    if (error) {
      if (error.name === 'AbortError') {
        setAlertData('Update timeout.');
      }
      else {
        setAlertData('Update failed: ' + error);
      }
    } else {
      setAlertData('Update failed.');
    }
    console.error('Error fetching data:', error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchDebug() {
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort(), 10 * 1000);

  try {
    const response = await fetch('/debug/', { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const responseData = await response.arrayBuffer();
    lastDebugDate = new Date(Date.now());
    return DebugData.decodeOne(responseData);
  }
  catch (error) {
    setAlertDebug('Failed to fetch debug data.');
    console.error('Error fetching debug data:', error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

function updateDebug(response) {
  const cells = document.querySelectorAll('#debug tbody tr td:nth-child(2)');
  if (!cells || cells.length < 3) {
    return;
  }

  function formatUptime(milliseconds) {
    if (!Number.isFinite(milliseconds) || milliseconds < 0) {
      return 'N/A';
    }

    const totalSeconds = Math.floor(milliseconds / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return days > 0
      ? `${days}d ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  cells[0].textContent = formatWithUnit(response?.rssi, 'dBm');
  cells[1].textContent = formatWithUnit(response?.ram, 'B');
  cells[2].textContent = formatUptime(response?.uptimeMs);
  cells[3].textContent = `${String(lastDebugDate.getHours()).padStart(2, '0')}:${String(lastDebugDate.getMinutes()).padStart(2, '0')}:${String(lastDebugDate.getSeconds()).padStart(2, '0')}`;
}

function updateTable() {
  const isDarkMode = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const cells = document.querySelectorAll('#table tbody tr td:nth-child(2)');// td:not(:first-child)');
  const hasReadings = Array.isArray(readingsCache) && readingsCache.length > 0;
  const lastReading = hasReadings ? readingsCache[readingsCache.length - 1] : null;

  const oneMinuteOffset = Math.round((1 * 60 * 1000) / UPDATE_INTERVAL);
  const tenMinuteOffset = Math.round((10 * 60 * 1000) / UPDATE_INTERVAL);
  const oneHourOffset = Math.round((60 * 60 * 1000) / UPDATE_INTERVAL);

  function getCo2Delta(offset) {
    if (!hasReadings || lastReading === null || readingsCache.length <= offset) {
      return null;
    }

    const previous = readingsCache[readingsCache.length - 1 - offset]?.co2;
    return !Number.isFinite(previous)
      ? null
      : Math.round(lastReading.co2 - previous);
  }

  function formatCo2Delta(cell, delta, unit = '') {
    if (!Number.isFinite(delta)) {
      cell.style.color = 'inherit';
      cell.classList.remove("color-red", "color-green");
      cell.textContent = 'N/A';
    }
    else if (delta > 0) {
      cell.classList.remove("color-green");
      cell.classList.add("color-red");
      cell.textContent = `+${delta} ${unit}`;
    } else if (delta < 0) {
      cell.classList.remove("color-red");
      cell.classList.add("color-green");
      cell.textContent = `${delta} ${unit}`;
    } else {
      cell.classList.remove("color-red", "color-green");
      cell.textContent = `0 ${unit}`;
    }
  }

  cells[0].textContent = formatWithUnit(lastReading?.co2, 'ppm');
  formatCo2Delta(cells[1], getCo2Delta(oneMinuteOffset), 'ppm');
  formatCo2Delta(cells[2], getCo2Delta(tenMinuteOffset), 'ppm');
  formatCo2Delta(cells[3], getCo2Delta(oneHourOffset), 'ppm');
  cells[4].textContent = formatWithUnit(lastReading?.temp?.toFixed(1), '°C');
  cells[5].textContent = formatWithUnit(lastReading?.hum?.toFixed(1), '%');
}

let chartHours = 12;
function updateChart() {
  const chart = document.getElementById('chart');
  if (readingsCache.length <= 0) {
    chart.innerHTML = '';
    return;
  }

  chart.onclick = () => {
    if (chartHours === 24) {
      chartHours = 12;
    } else if (chartHours === 12) {
      chartHours = 6;
    } else if (chartHours === 6) {
      chartHours = 3;
    } else if (chartHours === 3) {
      chartHours = 1;
    } else {
      chartHours = 24;
    }
    updateChart();
  };

  const take = chartHours * 60;
  const co2Values = readingsCache.slice(-take).map((reading) => reading.co2);
  const tempValues = readingsCache.slice(-take).map((reading) => reading.temp);

  const width = 800;
  const height = 300;
  const plotTop = 8;
  const plotBottom = height - 30;
  const plotHeight = plotBottom - plotTop;
  const axisY = plotBottom;
  const labelY = height - 6;
  const plotLeft = 44;
  const plotRight = width - 52;
  const plotWidth = plotRight - plotLeft;
  const validCo2Values = co2Values.filter((value) => Number.isFinite(value) && value > 0);
  const co2DataMin = validCo2Values.length > 0 ? Math.min(...validCo2Values) : 0;
  const co2DataMax = validCo2Values.length > 0 ? Math.max(...validCo2Values) : 1000;
  const co2Min = Math.floor(co2DataMin / 100) * 100;
  const co2Max = Math.max(co2Min + 100, Math.ceil(co2DataMax / 100) * 100);
  const co2Range = co2Max - co2Min;

  const validTempValues = tempValues.filter((value) => Number.isFinite(value) && value != 0);
  const tempDataMin = validTempValues.length > 0 ? Math.min(...validTempValues) : 0;
  const tempDataMax = validTempValues.length > 0 ? Math.max(...validTempValues) : 30;
  const tempYMin = Math.floor((tempDataMin - 1) * 2) / 2;
  const tempYMax = Math.ceil((tempDataMax + 1) * 2) / 2;
  const tempYRange = Math.max(1, tempYMax - tempYMin);

  const pointCount = Math.max(co2Values.length, tempValues.length);
  const stepX = pointCount > 1 ? plotWidth / (pointCount - 1) : 0;

  function buildSeriesPoints(values, min, range) {
    if (!Array.isArray(values) || values.length === 0) {
      return '';
    }

    return values
      .map((value, index) => {
        if (!Number.isFinite(value)) {
          return null;
        }
        const x = plotLeft + index * stepX;
        const clampedValue = Math.min(min + range, Math.max(min, value));
        const y = plotBottom - ((clampedValue - min) / range) * plotHeight;
        return `${x},${y}`;
      })
      .filter((point) => point !== null)
      .join(' ');
  }

  const co2Points = buildSeriesPoints(co2Values, co2Min, co2Range);
  const tempPoints = buildSeriesPoints(tempValues, tempYMin, tempYRange);

  let timeAxis = '';
  for (let hour = 0; hour <= chartHours; hour++) {
    const x = plotLeft + (hour / chartHours) * plotWidth;
    const label = hour === chartHours ? 'Now' : `${chartHours - hour}h`;
    timeAxis += `<line x1="${x}" y1="${plotTop}" x2="${x}" y2="${axisY}" stroke="currentColor" stroke-opacity="0.25" />`;
    timeAxis += `<text x="${x}" y="${labelY}" text-anchor="middle" fill="currentColor">${label}</text>`;
  }

  const isDarkMode = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const co2Color = isDarkMode ? '#F11' : '#C00';
  const tempColor = isDarkMode ? '#FA8' : '#D62';
  const ppmColors = [
    { to: 500, color: isDarkMode ? '#3FA' : '#2b8' },
    { to: 1000, color: isDarkMode ? '#6F6' : '#4a4' },
    { to: 1500, color: isDarkMode ? '#DF4' : '#ba4' },
    { to: 2000, color: isDarkMode ? '#FB6' : '#c96' },
    { to: 2500, color: isDarkMode ? '#F88' : '#c66' },
    { to: 3000, color: '#E44' },
    { to: Infinity, color: '#A22' }
  ];

  const styles = [
    `.co2-series { stroke: ${co2Color}; stroke-width: 2; stroke-opacity: 0.85; fill: none; }`,
    `.temp-series { stroke: ${tempColor}; stroke-width: 2; stroke-opacity: 0.85; fill: none; }`,
    `.co2-label { fill: ${co2Color}; }`,
    `.temp-label { fill: ${tempColor}; }`
  ];
  
  let ppmBands = '';
  let bandStart = co2Min;
  for (const band of ppmColors) {
    const bandEnd = Math.min(band.to, co2Max);
    if (bandEnd <= bandStart) {
      continue;
    }
    const yTop = plotBottom - ((bandEnd - co2Min) / co2Range) * plotHeight;
    const yBottom = plotBottom - ((bandStart - co2Min) / co2Range) * plotHeight;
    ppmBands += `<rect x="${plotLeft}" y="${yTop}" width="${plotWidth}" height="${yBottom - yTop}" fill="${band.color}" fill-opacity="0.14" />`;
    bandStart = bandEnd;
    if (bandStart >= co2Max) {
      break;
    }
  }

  const co2Thresholds = ppmColors
    .map((entry) => entry.to)
    .filter((value) => Number.isFinite(value) && value > co2Min && value < co2Max);
  const co2Ticks = [co2Min, ...co2Thresholds, co2Max]
    .filter((value, index, allValues) => allValues.indexOf(value) === index)
    .sort((a, b) => a - b);
  let co2AxisLabels = '';
  for (const tick of co2Ticks) {
    const y = plotBottom - ((tick - co2Min) / co2Range) * plotHeight;
    co2AxisLabels += `<text class="co2-label" x="${plotLeft - 6}" y="${y + 4}" text-anchor="end">${tick}</text>`;
  }

  const tempTicks = [];
  const tempTickMin = Math.floor(tempYMin);
  const tempTickMax = Math.ceil(tempYMax);
  for (let tick = tempTickMin; tick <= tempTickMax; tick++) {
    tempTicks.push(Math.round(tick * 100) / 100);
  }
  const labelsMax = 8;
  const labelsInterval = Math.max(1, Math.ceil((tempTickMax - tempTickMin + 1) / labelsMax));
  let tempAxisLabels = '';
  for (let i = 0; i < tempTicks.length; i++) {
    const tick = tempTicks[i];
    if (i % labelsInterval !== 0 && i !== tempTicks.length - 1) {
      continue;
    }
    const y = plotBottom - ((tick - tempYMin) / tempYRange) * plotHeight;
    if (y < plotTop || y > plotBottom) {
      continue;
    }
    tempAxisLabels += `<text class="temp-label" x="${plotRight + 6}" y="${y + 4}" text-anchor="start">${tick.toFixed(1)}°C</text>`;
  }

  const title = `<title>CO₂ and Temperature over the last ${chartHours} hour${chartHours > 1 ? 's' : ''}\nClick to change time frame.</title>`;
  const defs = `<defs><style>${styles.join('\n')}</style></defs>`;
  const bottomAxis = `<line x1="${plotLeft}" y1="${axisY}" x2="${plotRight}" y2="${axisY}" stroke="currentColor" stroke-opacity="0.6" />`;
  const leftAxis = `<line x1="${plotLeft}" y1="${plotTop}" x2="${plotLeft}" y2="${plotBottom}" stroke="currentColor" stroke-opacity="0.4" />`;
  const rightAxis = `<line x1="${plotRight}" y1="${plotTop}" x2="${plotRight}" y2="${plotBottom}" stroke="currentColor" stroke-opacity="0.4" />`;
  const co2Series = co2Points.length > 0 ? `<polyline class="co2-series" points="${co2Points}" />` : '';
  const tempSeries = tempPoints.length > 0 ? `<polyline class="temp-series" points="${tempPoints}" />` : '';

  chart.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${title}${defs}${ppmBands}${timeAxis}${co2AxisLabels}${tempAxisLabels}${bottomAxis}${leftAxis}${rightAxis}${tempSeries}${co2Series}</svg>`;
}

function formatAlertMessage(message) {
  if (!message) { return ''; }
  const timestamp = new Date().toLocaleTimeString('en-GB', { hour12: false });
  return `[${timestamp}] ${message}`;
}

function formatWithUnit(value, unit) {
  return typeof value === 'string'
    ? `${value} ${unit}`
    : Number.isFinite(value)
      ? `${value} ${unit}`
      : `N/A ${unit}`;
}

document.addEventListener('DOMContentLoaded', async () => {
  alertData = document.getElementById('alert-data');
  alertDebug = document.getElementById('alert-debug');
  await initialize();
  setInterval(update, UPDATE_INTERVAL);
});
