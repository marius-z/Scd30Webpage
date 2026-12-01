export class Scd30Api extends HTMLElement {
  static TAG = 'scd30-api';

  connectedCallback() {
    this.classList.add('scd30');
    this.innerHTML = `<h3>API</h3>
<table>
    <tbody>
        <tr><td><a href="/debug/" target="_blank" rel="noopener noreferrer">/debug/</a></td><td>DebugData (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/cache/" target="_blank" rel="noopener noreferrer">/cache/</a></td><td>Scd30Data[] (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/cache/json" target="_blank" rel="noopener noreferrer">/cache/json</a></td><td>Scd30Data[] (&#x1F5CE; JSON)</td></tr>
        <tr><td><a href="/cache/co2" target="_blank" rel="noopener noreferrer">/cache/co2</a></td><td>uint16_t[] (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/cache/temperature" target="_blank" rel="noopener noreferrer">/cache/temperature</a></td><td>float[] (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/cache/humidity" target="_blank" rel="noopener noreferrer">/cache/humidity</a></td><td>float[] (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/current/" target="_blank" rel="noopener noreferrer">/current/</a></td><td>Scd30Data (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/current/json" target="_blank" rel="noopener noreferrer">/current/json</a></td><td>Scd30Data (&#x1F5CE; JSON)</td></tr>
        <tr><td><a href="/current/co2" target="_blank" rel="noopener noreferrer">/current/co2</a></td><td>uint16_t (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/current/temperature" target="_blank" rel="noopener noreferrer">/current/temperature</a></td><td>float (&#x1F522; Binary)</td></tr>
        <tr><td><a href="/current/humidity" target="_blank" rel="noopener noreferrer">/current/humidity</a></td><td>float (&#x1F522; Binary)</td></tr>
    </tbody>
</table>
<h3>C++ Structs</h3>
<p>
    <label for="scd30-struct">Scd30Data</label>
    <textarea id="scd30-struct" rows="5" readonly onfocus="this.select()">struct Scd30Data {
  uint16_t co2;
  float temp;
  float hum;
};</textarea>
</p>
<p>
    <label for="debug-struct">DebugData</label>
    <textarea id="debug-struct" rows="5" readonly onfocus="this.select()">struct DebugData {
  int32_t rssi;
  int32_t ram;
  uint32_t uptimeMs;
};</textarea>
</p>`;
  }
}

customElements.define(Scd30Api.TAG, Scd30Api);
