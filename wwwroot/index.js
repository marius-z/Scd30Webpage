import { Scd30Data } from '/Scd30Data.js';
import { DebugData } from '/DebugData.js';
import './Scd30Chart.js';
import './Scd30Table.js';
import './Scd30Debug.js';
import './Scd30Api.js';

const UPDATE_INTERVAL = 60 * 1000;
const MAX_CACHED_VALUES = 24 * 60;
const readingsCache = [];

async function initialize(chartEl, tableEl, debugEl) {
  const cachedReadings = await fetchCache(tableEl);
  if (cachedReadings !== null) {
    readingsCache.push(...cachedReadings.slice(-MAX_CACHED_VALUES));
  }
  tableEl.update(readingsCache, UPDATE_INTERVAL);
  chartEl.update(readingsCache);

  const debugData = await fetchDebug(debugEl);
  if (debugData !== null) {
    debugEl.update(debugData);
  }
}

async function update(chartEl, tableEl, debugEl) {
  const data = await fetchCurrent(tableEl);
  if (data !== null) {
    tableEl.update(readingsCache, UPDATE_INTERVAL);
    chartEl.update(readingsCache);
  }

  const debugData = await fetchDebug(debugEl);
  if (debugData !== null) {
    debugEl.update(debugData);
  }
}

async function fetchCache(tableEl) {
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort(), 20 * 1000);

  try {
    const response = await fetch('/cache/', { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const responseData = await response.arrayBuffer();
    const fetchedReadings = Scd30Data.decodeMany(responseData);
    tableEl.setAlert('');
    return fetchedReadings;
  }
  catch (error) {
    tableEl.setAlert(error?.name === 'AbortError' ? 'Update timeout.' : 'Update failed: ' + error);
    console.error('Error fetching data:', error);
  }
  finally {
    clearTimeout(timeoutId);
  }
  return null;
}

async function fetchCurrent(tableEl) {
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
    tableEl.setAlert('');
    return currentReading;
  }
  catch (error) {
    tableEl.setAlert(error?.name === 'AbortError' ? 'Update timeout.' : 'Update failed: ' + error);
    console.error('Error fetching data:', error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchDebug(debugEl) {
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort(), 10 * 1000);

  try {
    const response = await fetch('/debug/', { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const responseData = await response.arrayBuffer();
    debugEl.setAlert('');
    return DebugData.decodeOne(responseData);
  }
  catch (error) {
    debugEl.setAlert(error?.name === 'AbortError' ? 'Debug update timeout.' : 'Failed to fetch debug data.');
    console.error('Error fetching debug data:', error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const chartEl = document.querySelector('scd30-chart');
  const tableEl = document.querySelector('scd30-table');
  const debugEl = document.querySelector('scd30-debug');
  await initialize(chartEl, tableEl, debugEl);
  async function scheduleUpdate() {
    await update(chartEl, tableEl, debugEl);
    setTimeout(scheduleUpdate, UPDATE_INTERVAL);
  }
  setTimeout(scheduleUpdate, UPDATE_INTERVAL);
});