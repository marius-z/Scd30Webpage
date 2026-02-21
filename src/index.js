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
    static decode(view, offset) {
        if (offset < 0 || offset + Scd30Reading.BINARY_SIZE > view.byteLength) {
            return null;
        }

        const co2 = view.getUint16(offset, true);
        const temperature = view.getFloat32(offset + 2, true);
        const humidity = view.getFloat32(offset + 6, true);
        return new Scd30Reading(co2, temperature, humidity);
    }
}

class DebugInfo {
    constructor(rssi, ram) {
        this.rssi = Number.isFinite(rssi) ? rssi : 0;
        this.ram = Number.isFinite(ram) ? ram : 0;
    }
    static BINARY_SIZE = 8; // int32 + int32
    static decode(view, offset) {
        if (offset < 0 || offset + DebugInfo.BINARY_SIZE > view.byteLength) {
            return null;
        }

        const rssi = view.getInt32(offset, true);
        const ram = view.getInt32(offset + 4, true);
        return new DebugInfo(rssi, ram);
    }
}

function decodeReadingsArray(buffer) {
    const view = new DataView(buffer);
    const decoded = [];

    for (let offset = 0; offset + Scd30Reading.BINARY_SIZE <= view.byteLength; offset += Scd30Reading.BINARY_SIZE) {
        const reading = Scd30Reading.decode(view, offset);
        if (reading !== null) {
            decoded.push(reading);
        }
    }

    return decoded;
}

function decodeReading(buffer) {
    const view = new DataView(buffer);
    return Scd30Reading.decode(view, 0);
}

function decodeDebug(buffer) {
    const view = new DataView(buffer);
    return DebugInfo.decode(view, 0);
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

    const linksHtml = endpoints
        .map((endpoint) => {
            const url = `${baseUrl}${endpoint}`;
            return `<li><a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a></li>`;
        })
        .join('');

    info.innerHTML = `<p>API Endpoints</p><ul>${linksHtml}</ul>`;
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
        const fetchedReadings = decodeReadingsArray(responseData);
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
        const currentReading = decodeReading(responseData);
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
        return decodeDebug(responseData);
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

function updateDebug(response) {
    const cells = document.querySelectorAll('#debug tbody tr td:nth-child(2)');
    if (!cells || cells.length < 2) {
        return;
    }

    cells[0].textContent = response?.rssi !== undefined ? response.rssi : 'N/A';
    cells[1].textContent = response?.ram !== undefined ? response.ram : 'N/A';
}

function updateTable() {
    const cells = document.querySelectorAll('#table tbody tr td:nth-child(2)');// td:not(:first-child)');
    const hasReadings = Array.isArray(readingsCache) && readingsCache.length > 0;
    const lastReading = hasReadings ? readingsCache[readingsCache.length - 1] : null;
    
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

    function formatCo2Delta(cell, delta) {
        if (!Number.isFinite(delta)) {
            cell.style.color = 'inherit';
            cell.textContent = 'N/A';
            return;
        }
        if (delta > 0) {
            cell.style.color = '#E88';
            cell.textContent = `+${delta}`;
        } else if (delta < 0) {
            cell.style.color = '#8E8';
            cell.textContent = `${delta}`;
        } else {
            cell.style.color = 'inherit';
            cell.textContent = '0';
        }
    }

    cells[0].textContent = Number.isFinite(lastReading?.co2) ? lastReading.co2 : 'N/A';
    formatCo2Delta(cells[1], getCo2Delta(tenMinuteOffset));
    formatCo2Delta(cells[2], getCo2Delta(oneHourOffset));
    cells[3].textContent = Number.isFinite(lastReading?.temp) ? lastReading.temp.toFixed(1) : 'N/A';
    cells[4].textContent = Number.isFinite(lastReading?.hum) ? lastReading.hum.toFixed(1) : 'N/A';
}

function updateChart() {
    const chart = document.getElementById('chart');
    if (readingsCache.length <= 0) {
        chart.innerHTML = '';
        return;
    }
    const co2Values = readingsCache.map((reading) => reading.co2);
    const tempValues = readingsCache.map((reading) => reading.temp);

    const width = 640;
    const height = 250;
    const plotTop = 8;
    const plotBottom = height - 30;
    const plotHeight = plotBottom - plotTop;
    const axisY = plotBottom;
    const labelY = height - 6;
    const plotLeft = 44;
    const plotRight = width - 52;
    const plotWidth = plotRight - plotLeft;
    const validCo2Values = co2Values.filter((value) => Number.isFinite(value) && value > 0);
    const dataMin = validCo2Values.length > 0 ? Math.min(...validCo2Values) : 0;
    const dataMax = validCo2Values.length > 0 ? Math.max(...validCo2Values) : 1000;
    const yMin = Math.floor(dataMin / 100) * 100;
    const yMax = Math.max(yMin + 100, Math.ceil(dataMax / 100) * 100);
    const yRange = yMax - yMin;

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

    const co2Points = buildSeriesPoints(co2Values, yMin, yRange);
    const tempPoints = buildSeriesPoints(tempValues, tempYMin, tempYRange);

    const totalHours = (UPDATE_INTERVAL * MAX_CACHED_VALUES) / (1000 * 60 * 60);
    let hourMarks = '';
    for (let hour = 0; hour <= totalHours; hour++) {
        const x = plotLeft + (hour / totalHours) * plotWidth;
        const label = hour === totalHours ? 'Now' : `${totalHours - hour}h`;
        hourMarks += `<line x1="${x}" y1="${plotTop}" x2="${x}" y2="${axisY}" stroke="currentColor" stroke-opacity="0.25" />`;
        hourMarks += `<text x="${x}" y="${labelY}" text-anchor="middle" font-size="12" fill="currentColor">${label}</text>`;
    }

    const yTicks = Array.from({ length: 4 }, (_, index) => {
        if (index === 0) return yMin;
        if (index === 3) return yMax;
        return Math.round((yMin + (index * yRange) / 3) / 10) * 10;
    });
    let yMarks = '';
    for (const tick of yTicks) {
        const y = plotBottom - ((tick - yMin) / yRange) * plotHeight;
        yMarks += `<line x1="${plotLeft}" y1="${y}" x2="${plotRight}" y2="${y}" stroke="currentColor" stroke-opacity="0.2" />`;
        yMarks += `<text x="${plotLeft - 6}" y="${y + 4}" text-anchor="end" font-size="12" fill="red">${tick}</text>`;
    }

    const tempTicks = Array.from({ length: 4 }, (_, index) => {
        if (index === 0) return tempYMin;
        if (index === 3) return tempYMax;
        const tickValue = tempYMin + (index * tempYRange) / 3;
        return Math.round(tickValue * 10) / 10;
    });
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

    chart.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${hourMarks}${yMarks}${tempAxisMarks}${axis}${leftAxis}${rightAxis}${co2Series}${tempSeries}</svg>`;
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
