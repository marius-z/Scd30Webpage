export class DebugInfo {
    constructor(rssi, ram, uptimeMs) {
        this.rssi = Number.isFinite(rssi) ? rssi : 0;
        this.ram = Number.isFinite(ram) ? ram : 0;
        this.uptimeMs = Number.isFinite(uptimeMs) ? uptimeMs : 0;
    }

    static BINARY_SIZE = 12; // int32 + int32 + uint32

    static _decode(view, offset) {
        if (offset < 0 || offset + DebugInfo.BINARY_SIZE > view.byteLength) {
            return null;
        }

        const rssi = view.getInt32(offset, true);
        const ram = view.getInt32(offset + 4, true);
        const uptimeMs = view.getUint32(offset + 8, true);
        return new DebugInfo(rssi, ram, uptimeMs);
    }

    static decodeOne(buffer) {
        const view = new DataView(buffer);
        return DebugInfo._decode(view, 0);
    }
}
