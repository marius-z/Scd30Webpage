export class Scd30Reading {
    constructor(co2, temperature, humidity) {
        this.co2 = Number.isFinite(co2) ? co2 : 0;
        this.temp = Number.isFinite(temperature) ? temperature : 0;
        this.hum = Number.isFinite(humidity) ? humidity : 0;
    }

    static BINARY_SIZE = 2 + 4 + 4; // uint16 + float32 + float32

    static _decode(view, offset) {
        if (offset < 0 || offset + Scd30Reading.BINARY_SIZE > view.byteLength) {
            return null;
        }

        const co2 = view.getUint16(offset, true);
        const temperature = view.getFloat32(offset + 2, true);
        const humidity = view.getFloat32(offset + 6, true);
        return new Scd30Reading(co2, temperature, humidity);
    }

    static decodeOne(buffer) {
        const view = new DataView(buffer);
        return Scd30Reading._decode(view, 0);
    }

    static decodeArray(buffer) {
        const view = new DataView(buffer);
        const decoded = [];

        for (let offset = 0; offset + Scd30Reading.BINARY_SIZE <= view.byteLength; offset += Scd30Reading.BINARY_SIZE) {
            const reading = Scd30Reading._decode(view, offset);
            if (reading !== null) {
                decoded.push(reading);
            }
        }

        return decoded;
    }
}
