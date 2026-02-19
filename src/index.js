const UPDATE_INTERVAL = 60 * 1000;
const MAX_CO2_VALUES = 300;
const co2Values = [];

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
        co2Values.push(...(data.co2Values || []).slice(-MAX_CO2_VALUES));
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
            if (co2Values.length > MAX_CO2_VALUES) {
                co2Values.shift();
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
    if (!co2Values || co2Values.length === 0) {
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
    const plotRight = width - 24;
    const plotWidth = plotRight - plotLeft;
    const dataMin = Math.min(...co2Values.filter(x=> x > 0));
    const dataMax = Math.max(...co2Values);
    const yMin = Math.floor(dataMin / 100) * 100;
    const yMax = Math.ceil(dataMax / 100) * 100;
    const yRange = yMax - yMin;
    const stepX = co2Values.length > 1 ? plotWidth / (co2Values.length - 1) : 0;

    const points = co2Values
        .map((value, index) => {
            const x = plotLeft + index * stepX;
            const clampedValue = Math.min(yMax, Math.max(yMin, value));
            const y = plotBottom - ((clampedValue - yMin) / yRange) * plotHeight;
            return `${x},${y}`;
        })
        .join(' ');

    const totalHours = (UPDATE_INTERVAL * MAX_CO2_VALUES) / (1000 * 60 * 60);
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

    const axis = `<line x1="${plotLeft}" y1="${axisY}" x2="${plotRight}" y2="${axisY}" stroke="currentColor" stroke-opacity="0.6" />`;

    chart.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${hourMarks}${yMarks}${axis}<polyline fill="none" stroke="currentColor" stroke-width="2" points="${points}" /></svg>`;
}

document.addEventListener('DOMContentLoaded', async () => {
    await initial();
    setInterval(update, UPDATE_INTERVAL);
});
