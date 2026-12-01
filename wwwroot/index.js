import { Scd30Data } from '/Scd30Data.js';
import { DebugData } from '/DebugData.js';
import { Scd30Chart} from  './Scd30Chart.js';
import { Scd30Table } from './Scd30Table.js';
import { Scd30Debug } from './Scd30Debug.js';
import { Scd30Api } from './Scd30Api.js';

const UPDATE_INTERVAL = 60 * 1000;
const MAX_CACHED_VALUES = 24 * 60;
const readingsCache = [];

async function initialize() {
  const chartEl = document.querySelector(Scd30Chart.TAG);
  const tableEl = document.querySelector(Scd30Table.TAG);
  const debugEl = document.querySelector(Scd30Debug.TAG);

  await initializeCache(chartEl, tableEl);
  await updateDebug(debugEl);

  async function scheduleUpdate() {
    await update(chartEl, tableEl, debugEl);
    setTimeout(scheduleUpdate, UPDATE_INTERVAL);
  }
  setTimeout(scheduleUpdate, UPDATE_INTERVAL);
}

async function update(chartEl, tableEl, debugEl) {
  await updateData(chartEl, tableEl);
  await updateDebug(debugEl);
}

async function initializeCache(chartEl, tableEl) {
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort(), 20 * 1000);

  try {
    const response = await fetch('/cache/', { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const responseData = await response.arrayBuffer();
    const fetchedReadings = Scd30Data.decodeMany(responseData);
    readingsCache.push(...fetchedReadings.slice(-MAX_CACHED_VALUES));
    tableEl.update(readingsCache, UPDATE_INTERVAL);
    chartEl.update(readingsCache);
  }
  catch (error) {
    tableEl.setAlert(error?.name === 'AbortError' ? 'Update timeout.' : 'Update failed: ' + error);
    console.error('Error fetching data:', error);
  }
  finally {
    clearTimeout(timeoutId);
  }
}

async function updateData(chartEl, tableEl) {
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
      tableEl.update(readingsCache, UPDATE_INTERVAL);
      chartEl.update(readingsCache);
    }
  }
  catch (error) {
    tableEl.setAlert(error?.name === 'AbortError' ? 'Update timeout.' : 'Update failed: ' + error);
    console.error('Error fetching data:', error);
  }
  finally {
    clearTimeout(timeoutId);
  }
}

async function updateDebug(debugEl) {
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort(), 10 * 1000);

  try {
    const response = await fetch('/debug/', { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const responseData = await response.arrayBuffer();
    const debugData = DebugData.decodeOne(responseData);
    if (debugData !== null) {
      debugEl.update(debugData);
    }
  }
  catch (error) {
    debugEl.setAlert(error?.name === 'AbortError' ? 'Debug update timeout.' : 'Failed to fetch debug data.');
    console.error('Error fetching debug data:', error);
  }
  finally {
    clearTimeout(timeoutId);
  }
}

document.addEventListener('DOMContentLoaded', async () => await initialize());
