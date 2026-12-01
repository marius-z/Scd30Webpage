export function formatAlertMessage(message) {
  if (!message) { return ''; }
  const timestamp = new Date().toLocaleTimeString('en-GB', { hour12: false });
  return `[${timestamp}] ${message}`;
}

export function formatWithUnit(value, unit) {
  return typeof value === 'string'
    ? `${value} ${unit}`
    : Number.isFinite(value)
      ? `${value} ${unit}`
      : `N/A ${unit}`;
}