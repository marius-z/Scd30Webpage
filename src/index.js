const UPDATE_INTERVAL = 60 * 1000;
const MAX_CACHED_VALUES = 300;
const co2Values = [];
const tempValues = [];

async function initial() {
    const errorText = document.getElementById('errorText');
    const abort = new AbortController();
    const timeoutId = setTimeout(() => abort.abort(), 20 * 1000);

    try {
        const response = await fetch('/data', { signal: abort.signal });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        co2Values.push(...(data.co2Values || []).slice(-MAX_CACHED_VALUES));
        tempValues.push(...Array(MAX_CACHED_VALUES).fill(20));        
        updateTable(data);
        updateChart(data);
    }
    catch (error) {
        if (error) {
            if(error.name === 'AbortError') {
                errorText.textContent = 'Update timeout.';
            }
            else {
                errorText.textContent = 'Update failed. ' + error;
            }
        } else {
            errorText.textContent = 'Update failed.';
        }
        console.error('Error fetching data:', error);
        return null;
    } finally {
        clearTimeout(timeoutId);
    }
}

async function update() {
    let data = await updateData();
    if (data === null) {
        return;
    }
    updateTable(data);
    updateChart(data);
}

async function updateData() {
    const errorText = document.getElementById('errorText');
    const abort = new AbortController();
    const timeoutId = setTimeout(() => abort.abort(), 10 * 1000);

    try {
        const response = await fetch('/current', { signal: abort.signal });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        if (typeof data.co2 === 'number' && Number.isFinite(data.co2)) {
            co2Values.push(data.co2);
            if (co2Values.length > MAX_CACHED_VALUES) {
                co2Values.shift();
            }
        }
        if (typeof data.temperature === 'number' && Number.isFinite(data.temperature)) {
            tempValues.push(data.temperature);
            if (tempValues.length > MAX_CACHED_VALUES) {
                tempValues.shift();
            }
        }

        errorText.textContent = '';
        return data;
    }
    catch (error) {
        if (error) {
            if(error.name === 'AbortError') {
                errorText.textContent = 'Update timeout.';
            }
            else {
                errorText.textContent = 'Update failed. ' + error;
            }
        } else {
            errorText.textContent = 'Update failed.';
        }
        console.error('Error fetching data:', error);
        return null;
    } finally {
        clearTimeout(timeoutId);
    }
}

function updateTable(data) {
    const cells = document.querySelectorAll('tbody tr td:nth-child(2)');// td:not(:first-child)');
    const hasCo2Values = Array.isArray(co2Values) && co2Values.length > 0;
    const lastCo2 = hasCo2Values ? co2Values[co2Values.length - 1] : null;
    const hasTempValues = Array.isArray(tempValues) && tempValues.length > 0;
    const lastTemp = hasTempValues ? tempValues[tempValues.length - 1] : null;
    const tenMinuteOffset = Math.round((10 * 60 * 1000) / UPDATE_INTERVAL);
    const oneHourOffset = Math.round((60 * 60 * 1000) / UPDATE_INTERVAL);

    function getCo2Delta(offset) {
        if (!hasCo2Values || lastCo2 === null || co2Values.length <= offset) {
            return null;
        }

        const previous = co2Values[co2Values.length - 1 - offset];
        if (!Number.isFinite(previous)) {
            return null;
        }

        return Math.round(lastCo2 - previous);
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

    cells[0].textContent = hasCo2Values ? co2Values[co2Values.length - 1] : 'N/A';
    formatCo2Delta(cells[1], getCo2Delta(tenMinuteOffset));
    formatCo2Delta(cells[2], getCo2Delta(oneHourOffset));
    cells[3].textContent = data.temperature !== undefined ? data.temperature.toFixed(1) : 'N/A';
    cells[4].textContent = data.humidity !== undefined ? data.humidity.toFixed(1) : 'N/A';
    cells[5].textContent = data.wifiRssi !== undefined ? data.wifiRssi : 'N/A';
    cells[6].textContent = data.freeRam !== undefined ? data.freeRam : 'N/A';
}

function updateChart(data) {
    const chart = document.getElementById('chart');
    const hasCo2Values = Array.isArray(co2Values) && co2Values.length > 0;
    const hasTempValues = Array.isArray(tempValues) && tempValues.length > 0;
    if (!hasCo2Values && !hasTempValues) {
        chart.innerHTML = '';
        return;
    }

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
    const validCo2Values = hasCo2Values ? co2Values.filter((value) => Number.isFinite(value) && value > 0) : [];
    const dataMin = validCo2Values.length > 0 ? Math.min(...validCo2Values) : 0;
    const dataMax = validCo2Values.length > 0 ? Math.max(...validCo2Values) : 1000;
    const yMin = Math.floor(dataMin / 100) * 100;
    const yMax = Math.max(yMin + 100, Math.ceil(dataMax / 100) * 100);
    const yRange = yMax - yMin;

    const validTempValues = hasTempValues ? tempValues.filter((value) => Number.isFinite(value) && value > 0) : [];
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
        yMarks += `<text x="${plotLeft - 6}" y="${y + 4}" text-anchor="end" font-size="12" fill="currentColor">${tick}</text>`;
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
    await initial();
    setInterval(update, UPDATE_INTERVAL);
});
