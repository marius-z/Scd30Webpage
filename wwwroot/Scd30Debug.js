import { formatAlertMessage, formatWithUnit } from './utils.js';

export class Scd30Debug extends HTMLElement {
  static TAG = 'scd30-debug';

  #lastUpdated = null;

  connectedCallback() {
    this.classList.add('scd30');
    this.innerHTML = `<h3>Debug</h3>
<table><tbody>
<tr><td>Signal strength</td><td></td></tr>
<tr><td>Free RAM</td><td></td></tr>
<tr><td>Uptime</td><td></td></tr>
<tr><td>Last Update</td><td></td></tr>
</tbody></table>
<div></div>`;
    this._alertEl = this.lastElementChild;
  }

  update(debugData) {
    this.#lastUpdated = new Date();
    const cells = this.querySelectorAll('tbody tr td:nth-child(2)');
    if (!cells || cells.length < 4) {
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

    const d = this.#lastUpdated;
    cells[0].textContent = formatWithUnit(debugData?.rssi, 'dBm');
    cells[1].textContent = formatWithUnit(debugData?.ram, 'B');
    cells[2].textContent = formatUptime(debugData?.uptimeMs);
    cells[3].textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  setAlert(message) {
    if (this._alertEl) {
      this._alertEl.textContent = formatAlertMessage(message);
    }
  }
}

customElements.define(Scd30Debug.TAG, Scd30Debug);
