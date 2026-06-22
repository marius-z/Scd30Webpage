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

export class Scd30Table extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<h3>SCD30</h3>
<table><tbody>
<tr><td>CO2</td><td></td></tr>
<tr><td>CO2 &Delta; 1min</td><td></td></tr>
<tr><td>CO2 &Delta; 10min</td><td></td></tr>
<tr><td>CO2 &Delta; 1h</td><td></td></tr>
<tr><td>Temperature</td><td></td></tr>
<tr><td>Humidity</td><td></td></tr>
</tbody></table>
<div></div>`;
    this._alertEl = this.lastElementChild;
  }

  update(readings, updateInterval) {
    const cells = this.querySelectorAll('tbody tr td:nth-child(2)');
    if (!cells || cells.length < 6) {
      return;
    }
    const hasReadings = Array.isArray(readings) && readings.length > 0;
    const lastReading = hasReadings ? readings[readings.length - 1] : null;

    const oneMinuteOffset = Math.round((1 * 60 * 1000) / updateInterval);
    const tenMinuteOffset = Math.round((10 * 60 * 1000) / updateInterval);
    const oneHourOffset = Math.round((60 * 60 * 1000) / updateInterval);

    function getCo2Delta(offset) {
      if (!hasReadings || lastReading === null || readings.length <= offset) {
        return null;
      }
      const previous = readings[readings.length - 1 - offset]?.co2;
      return !Number.isFinite(previous)
        ? null
        : Math.round(lastReading.co2 - previous);
    }

    function formatCo2Delta(cell, delta, unit = '') {
      if (!Number.isFinite(delta)) {
        cell.style.color = 'inherit';
        cell.classList.remove('color-red', 'color-green');
        cell.textContent = 'N/A';
      } else if (delta > 0) {
        cell.classList.remove('color-green');
        cell.classList.add('color-red');
        cell.textContent = `+${delta} ${unit}`;
      } else if (delta < 0) {
        cell.classList.remove('color-red');
        cell.classList.add('color-green');
        cell.textContent = `${delta} ${unit}`;
      } else {
        cell.classList.remove('color-red', 'color-green');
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

  setAlert(message) {
    if (this._alertEl) {
      this._alertEl.textContent = formatAlertMessage(message);
    }
  }
}

customElements.define('scd30-table', Scd30Table);
