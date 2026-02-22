const UPDATE_INTERVAL = 60 * 1000;
const MAX_CACHED_VALUES = 300;
const readingsCache = [];

class Scd30Reading {
    constructor(co2, temperature, humidity) {
        this.co2 = Number.isFinite(co2) ? co2 : 0;
        this.temp = Number.isFinite(temperature) ? temperature : 0;
        this.hum = Number.isFinite(humidity) ? humidity : 0;
    }
    static BINARY_SIZE = 2 + 4 + 4; // uint16 + float32 + float32
    static _decode(view, offset) {
        if (offset < 0 || offset + Scd30Reading.BINARY_SIZE > view.byteLength) {
            return null;
        }

        const co2 = view.getUint16(offset, true);
        const temperature = view.getFloat32(offset + 2, true);
        const humidity = view.getFloat32(offset + 6, true);
        return new Scd30Reading(co2, temperature, humidity);
    }
    static decodeOne(buffer) {
        const view = new DataView(buffer);
        return Scd30Reading._decode(view, 0);
    }
    static decodeArray(buffer) {
        const view = new DataView(buffer);
        const decoded = [];

        for (let offset = 0; offset + Scd30Reading.BINARY_SIZE <= view.byteLength; offset += Scd30Reading.BINARY_SIZE) {
            const reading = Scd30Reading._decode(view, offset);
            if (reading !== null) {
                decoded.push(reading);
            }
        }

        return decoded;
    }
}

class DebugInfo {
    constructor(rssi, ram, uptimeMs) {
        this.rssi = Number.isFinite(rssi) ? rssi : 0;
        this.ram = Number.isFinite(ram) ? ram : 0;
        this.uptimeMs = Number.isFinite(uptimeMs) ? uptimeMs : 0;
    }
    static BINARY_SIZE = 12; // int32 + int32 + uint32
    static _decode(view, offset) {
        if (offset < 0 || offset + DebugInfo.BINARY_SIZE > view.byteLength) {
            return null;
        }

        const rssi = view.getInt32(offset, true);
        const ram = view.getInt32(offset + 4, true);
        const uptimeMs = view.getUint32(offset + 8, true);
        return new DebugInfo(rssi, ram, uptimeMs);
    }
    static decodeOne(buffer) {
        const view = new DataView(buffer);
        return DebugInfo._decode(view, 0);
    }
}

function renderApiLinks() {
    const info = document.getElementById('info');
    if (!info) {
        return;
    }

    const protocol = window.location.protocol || 'http:';
    const hostname = window.location.hostname || 'localhost';
    const port = window.location.port ? `:${window.location.port}` : '';
    const baseUrl = `${protocol}//${hostname}${port}`;
    const endpoints = [
        '/debug/',
        '/cache/',
        '/cache/co2',
        '/cache/temperature',
        '/cache/humidity',
        '/current/',
        '/current/co2',
        '/current/temperature',
        '/current/humidity'
    ];

    const linksRowsHtml = endpoints
        .map((endpoint) => {
            const url = `${baseUrl}${endpoint}`;
            return `<tr><td><a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a></td></tr>`;
        })
        .join('');

        const structsHtml = [
                'struct Scd30Reading {',
                '  uint16_t co2;',
                '  float temp;',
                '  float hum;',
                '};',
                '',
                'struct DebugInfo {',
                '  int32_t rssi;',
                '  int32_t ram;',
                '  uint32_t uptimeMs;',
                '};'
        ].join('\n');

    info.innerHTML = `<p>API Endpoints</p><table><tbody>${linksRowsHtml}</tbody></table><p>C++ Structs</p><pre>${structsHtml}</pre>`;
}

async function initial() {
    const warnings = document.getElementById('warnings');
    const abort = new AbortController();
    const timeoutId = setTimeout(() => abort.abort(), 20 * 1000);

    try {
        const response = await fetch('/cache/', { signal: abort.signal });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const responseData = await response.arrayBuffer();
        const fetchedReadings = Scd30Reading.decodeArray(responseData);
        readingsCache.length = 0;
        for (const reading of fetchedReadings.slice(-MAX_CACHED_VALUES)) {
            readingsCache.push(reading);
        }

        updateTable();
        updateChart();
    }
    catch (error) {
        if (error) {
            if(error.name === 'AbortError') {
                warnings.textContent = 'Update timeout.';
            }
            else {
                warnings.textContent = 'Update failed. ' + error;
            }
        } else {
            warnings.textContent = 'Update failed.';
        }
        console.error('Error fetching data:', error);
        return null;
    } finally {
        clearTimeout(timeoutId);
    }
}

async function update() {
    const data = await updateData();
    if (data !== null) {
        updateTable();
        updateChart();
    }

    const debugData = await updateDebugData();
    if (debugData !== null) {
        updateDebug(debugData);
    }
}

async function updateData() {
    const warnings = document.getElementById('warnings');
    const abort = new AbortController();
    const timeoutId = setTimeout(() => abort.abort(), 10 * 1000);

    try {
        const response = await fetch('/current/', { signal: abort.signal });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const responseData = await response.arrayBuffer();
        const currentReading = Scd30Reading.decodeArray(responseData)[0] || null;
        if (currentReading !== null) {
            readingsCache.push(currentReading);
            if (readingsCache.length > MAX_CACHED_VALUES) {
                readingsCache.shift();
            }
        }
        warnings.textContent = '';
        return currentReading;
    }
    catch (error) {
        if (error) {
            if(error.name === 'AbortError') {
                warnings.textContent = 'Update timeout.';
            }
            else {
                warnings.textContent = 'Update failed. ' + error;
            }
        } else {
            warnings.textContent = 'Update failed.';
        }
        console.error('Error fetching data:', error);
        return null;
    } finally {
        clearTimeout(timeoutId);
    }
}

async function updateDebugData() {
    const abort = new AbortController();
    const timeoutId = setTimeout(() => abort.abort(), 10 * 1000);

    try {
        const response = await fetch('/debug/', { signal: abort.signal });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const responseData = await response.arrayBuffer();
        return DebugInfo.decodeOne(responseData);
    }
    catch (error) {
        const warnings = document.getElementById('warnings');
        warnings.textContent = 'Failed to fetch debug data.';
        console.error('Error fetching debug data:', error);
        return null;
    } finally {
        clearTimeout(timeoutId);
    }
}

function withUnit(value, unit) {
    return typeof value === 'string'
        ? `${value} ${unit}`
        : Number.isFinite(value)
            ? `${value} ${unit}`
            : 'N/A';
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

        if (days > 0) {
            return `${days}d ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
        }

        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }

    cells[0].textContent = withUnit(response?.rssi, 'dBm');
    cells[1].textContent = withUnit(response?.ram, 'B');
    cells[2].textContent = formatUptime(response?.uptimeMs);
}

function updateTable() {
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
        if (!Number.isFinite(previous)) {
            return null;
        }

        return Math.round(lastReading.co2 - previous);
    }

    function formatCo2Delta(cell, delta, unit = '') {
        if (!Number.isFinite(delta)) {
            cell.style.color = 'inherit';
            cell.textContent = 'N/A';
        }
        else if (delta > 0) {
            cell.style.color = '#E88';
            cell.textContent = `+${delta} ${unit}`;
        } else if (delta < 0) {
            cell.style.color = '#8E8';
            cell.textContent = `${delta} ${unit}`;
        } else {
            cell.style.color = 'inherit';
            cell.textContent = `0 ${unit}`;
        }
    }

    cells[0].textContent = withUnit(lastReading?.co2, 'ppm');
    formatCo2Delta(cells[1], getCo2Delta(oneMinuteOffset), 'ppm');
    formatCo2Delta(cells[2], getCo2Delta(tenMinuteOffset), 'ppm');
    formatCo2Delta(cells[3], getCo2Delta(oneHourOffset), 'ppm');
    cells[4].textContent = withUnit(lastReading?.temp?.toFixed(1), '°C');
    cells[5].textContent = withUnit(lastReading?.hum?.toFixed(1), '%');
}

function updateChart() {
    const chart = document.getElementById('chart');
    if (readingsCache.length <= 0) {
        chart.innerHTML = '';
        return;
    }
    const co2Values = readingsCache.map((reading) => reading.co2);
    const tempValues = readingsCache.map((reading) => reading.temp);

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

    const validTempValues = tempValues.filter((value) => Number.isFinite(value) && value > 0);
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

    const totalHours = (UPDATE_INTERVAL * MAX_CACHED_VALUES) / (1000 * 60 * 60);
    let hourMarks = '';
    for (let hour = 0; hour <= totalHours; hour++) {
        const x = plotLeft + (hour / totalHours) * plotWidth;
        const label = hour === totalHours ? 'Now' : `${totalHours - hour}h`;
        hourMarks += `<line x1="${x}" y1="${plotTop}" x2="${x}" y2="${axisY}" stroke="currentColor" stroke-opacity="0.25" />`;
        hourMarks += `<text x="${x}" y="${labelY}" text-anchor="middle" font-size="12" fill="currentColor">${label}</text>`;
    }

    const ppmColors = [
        {to: 1000, color:'#6F6'},
        {to: 1500, color:'#AF8'},
        {to: 2000, color:'#FF8'},
        {to: 2500, color:'#FA8'},
        {to: 3000, color:'#E44'},
        {to: Infinity, color:'#A22'}
    ];

    function getPpmColor(value) {
        const band = ppmColors.find((entry) => value <= entry.to);
        return band ? band.color : 'currentColor';
    }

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

    const rangeThresholdTicks = ppmColors
        .map((entry) => entry.to)
        .filter((value) => Number.isFinite(value) && value > co2Min && value < co2Max);

    const yTicks = [co2Min, ...rangeThresholdTicks, co2Max]
        .filter((value, index, allValues) => allValues.indexOf(value) === index)
        .sort((a, b) => a - b);

    let yMarks = '';
    for (const tick of yTicks) {
        const y = plotBottom - ((tick - co2Min) / co2Range) * plotHeight;
        if (tick === co2Min || tick === co2Max) {
            yMarks += `<line x1="${plotLeft}" y1="${y}" x2="${plotRight}" y2="${y}" stroke="currentColor" stroke-opacity="0.2" />`;
        }
        yMarks += `<text x="${plotLeft - 6}" y="${y + 4}" text-anchor="end" font-size="12" fill="${getPpmColor(tick)}">${tick}</text>`;
    }

    function getNiceStep(value) {
        if (!Number.isFinite(value) || value <= 0) {
            return 1;
        }

        const exponent = Math.floor(Math.log10(value));
        const fraction = value / Math.pow(10, exponent);
        const niceFractions = [1, 2, 2.5, 5, 10];
        const niceFraction = niceFractions.find((candidate) => fraction <= candidate) || 10;
        return niceFraction * Math.pow(10, exponent);
    }

    function getNextNiceStep(step) {
        const exponent = Math.floor(Math.log10(step));
        const scale = Math.pow(10, exponent);
        const fraction = step / scale;
        const orderedFractions = [1, 2, 2.5, 5, 10];
        const currentIndex = orderedFractions.findIndex((candidate) => Math.abs(candidate - fraction) < 1e-9);
        if (currentIndex >= 0 && currentIndex < orderedFractions.length - 1) {
            return orderedFractions[currentIndex + 1] * scale;
        }
        return orderedFractions[0] * scale * 10;
    }

    function buildTemperatureTicks(minValue, maxValue, maxIntermediateTicks = 5) {
        if (!Number.isFinite(minValue) || !Number.isFinite(maxValue) || maxValue <= minValue) {
            return [minValue, maxValue].filter((value) => Number.isFinite(value));
        }

        const targetSegments = maxIntermediateTicks + 1;
        let step = getNiceStep((maxValue - minValue) / targetSegments);

        let candidates = [];
        for (let iteration = 0; iteration < 8; iteration++) {
            const start = Math.ceil((minValue + 1e-9) / step) * step;
            candidates = [];

            for (let tick = start; tick < maxValue - 1e-9; tick += step) {
                candidates.push(Math.round(tick * 100) / 100);
            }

            if (candidates.length <= maxIntermediateTicks) {
                break;
            }
            step = getNextNiceStep(step);
        }

        return [minValue, ...candidates.slice(0, maxIntermediateTicks), maxValue];
    }

    const tempTicks = buildTemperatureTicks(tempYMin, tempYMax, 5);
    let tempAxisMarks = '';
    for (const tick of tempTicks) {
        const y = plotBottom - ((tick - tempYMin) / tempYRange) * plotHeight;
        tempAxisMarks += `<text x="${plotRight + 6}" y="${y + 4}" text-anchor="start" font-size="12" fill="orange">${tick.toFixed(1)}°C</text>`;
    }

    const axis = `<line x1="${plotLeft}" y1="${axisY}" x2="${plotRight}" y2="${axisY}" stroke="currentColor" stroke-opacity="0.6" />`;
    const leftAxis = `<line x1="${plotLeft}" y1="${plotTop}" x2="${plotLeft}" y2="${plotBottom}" stroke="currentColor" stroke-opacity="0.4" />`;
    const rightAxis = `<line x1="${plotRight}" y1="${plotTop}" x2="${plotRight}" y2="${plotBottom}" stroke="currentColor" stroke-opacity="0.4" />`;

    const co2Series = co2Points.length > 0 ? `<polyline fill="none" stroke="red" stroke-width="2" points="${co2Points}" />` : '';
    const tempSeries = tempPoints.length > 0 ? `<polyline fill="none" stroke="orange" stroke-width="2" stroke-dasharray="6 4" stroke-opacity="0.85" points="${tempPoints}" />` : '';

    chart.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${ppmBands}${hourMarks}${yMarks}${tempAxisMarks}${axis}${leftAxis}${rightAxis}${co2Series}${tempSeries}</svg>`;
}

document.addEventListener('DOMContentLoaded', async () => {
    renderApiLinks();
    await initial();
    const debugData = await updateDebugData();
    if (debugData !== null) {
        updateDebug(debugData);
    }
    setInterval(update, UPDATE_INTERVAL);
});
