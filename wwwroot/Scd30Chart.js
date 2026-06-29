export class Scd30Chart extends HTMLElement {
  static TAG = 'scd30-chart';

  #chartHours = 12;
  #lastReadings = null;

  connectedCallback() {
    this.classList.add('scd30');
    this.style.width = '100%';
    this.style.height = 'auto';
    this.addEventListener('click', () => {
      if (this.#chartHours === 24) {
        this.#chartHours = 12;
      } else if (this.#chartHours === 12) {
        this.#chartHours = 6;
      } else if (this.#chartHours === 6) {
        this.#chartHours = 3;
      } else if (this.#chartHours === 3) {
        this.#chartHours = 1;
      } else {
        this.#chartHours = 24;
      }
      if (this.#lastReadings) {
        this.update(this.#lastReadings);
      }
    });
  }

  update(readings) {
    this.#lastReadings = readings;
    if (!readings || readings.length <= 0) {
      this.innerHTML = '';
      return;
    }

    const chartHours = this.#chartHours;
    const take = chartHours * 60;
    const co2Values = readings.slice(-take).map((reading) => reading.co2);
    const tempValues = readings.slice(-take).map((reading) => reading.temp);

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

    this.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${title}${defs}${ppmBands}${timeAxis}${co2AxisLabels}${tempAxisLabels}${bottomAxis}${leftAxis}${rightAxis}${tempSeries}${co2Series}</svg>`;
  }
}

customElements.define(Scd30Chart.TAG, Scd30Chart);