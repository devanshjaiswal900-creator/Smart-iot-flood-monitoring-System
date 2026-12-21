import { RIVER } from '../lib/constants';
import { calculateWaterMetrics } from '../lib/waterMetrics';
import { clamp, gaussian, median, round, stdDev } from '../lib/math';
import { UltrasonicSensor } from './ultrasonicSensor';
import { RainGauge } from './rainGauge';
import { FlowSensor, PULSES_PER_M } from './flowSensor';

const pad = (n) => String(n).padStart(2, '0');
const stamp = (sec) => `[${pad(Math.floor(sec / 3600))}:${pad(Math.floor((sec % 3600) / 60))}:${pad(Math.floor(sec % 60))}]`;

/**
 * Virtual ESP32 microcontroller node. Every tick it behaves like the firmware:
 *  1. fires 5 ultrasonic pings and takes the MEDIAN (noise / spike filter)
 *  2. converts echo time -> distance -> water height -> level percentage
 *  3. counts rain-gauge tips and flow-sensor pulses
 *  4. runs self-diagnostics (flat-line, noisy, sensor fault)
 *  5. packages one JSON telemetry packet (what would go out over MQTT / HTTP)
 *  6. stores packets in a RAM queue while the network is down (store & forward)
 */
export class ESP32Node {
  constructor() {
    this.deviceId = 'ESP32-FLOOD-NODE-01';
    this.firmware = 'v1.0.0-sim';
    this.mqttTopic = 'flood/rs01/telemetry';
    this.ultrasonic = new UltrasonicSensor();
    this.rainGauge = new RainGauge();
    this.flowSensor = new FlowSensor();
    this.PINGS_PER_SAMPLE = 5;
    this.queueLimit = 300;
    this.reset();
  }

  reset() {
    this.seq = 0;
    this.uptimeS = 0;
    this.rssi = -58;
    this.batteryV = 4.08;
    this.cpuTempC = 41;
    this.queue = [];
    this.packetsSent = 0;
    this.packetsBuffered = 0;
    this._recentEchoes = [];
    this._noisyCycles = 0;
    this._lastGoodDistance = null;
    this.rainGauge.reset();
  }

  /** Run one sampling cycle. Returns the packet and the serial-monitor lines. */
  sample(env, { dtSimSec, ts, networkState }) {
    this.seq += 1;
    this.uptimeS += 1;
    const log = [];
    const t = stamp(this.uptimeS);

    // 1) ultrasonic: 5 pings -> median
    const pings = Array.from({ length: this.PINGS_PER_SAMPLE }, () => this.ultrasonic.ping(env.waterHeightCm, env.tempC));
    const valid = pings.filter((p) => p.valid);
    const distances = valid.map((p) => round(UltrasonicSensor.echoToDistanceCm(p.echoTimeUs, env.tempC), 2));
    let sensorStatus = 'OK';
    let distanceCm;
    let echoTimeUs = 0;

    if (valid.length < 3) {
      sensorStatus = 'FAULT';
      distanceCm = this._lastGoodDistance ?? RIVER.sensorMountHeightCm - 100;
      const err = pings.find((p) => !p.valid)?.error ?? 'NO_ECHO';
      log.push(`${t} [US]  ERROR ${err}: ${valid.length}/${this.PINGS_PER_SAMPLE} valid echoes. Holding last good value.`);
    } else {
      // JSN-SR04T style output resolution: whole centimetres
      distanceCm = Math.round(median(distances));
      echoTimeUs = Math.round(median(valid.map((p) => p.echoTimeUs)));
      this._lastGoodDistance = distanceCm;

      // Noise: the median already rejects single bad echoes, so only flag the
      // sensor when the spread stays high for 3 cycles in a row.
      this._noisyCycles = stdDev(distances) > 8 ? this._noisyCycles + 1 : 0;
      if (this._noisyCycles >= 3) sensorStatus = 'NOISY';

      // Flat-line: real echo times always jitter by a few microseconds. Ten
      // identical values in a row means the sensor output is stuck.
      this._recentEchoes.push(echoTimeUs);
      if (this._recentEchoes.length > 10) this._recentEchoes.shift();
      const flat = this._recentEchoes.length >= 10 && this._recentEchoes.every((e) => e === this._recentEchoes[0]);
      if (flat) sensorStatus = 'FLATLINE';
    }

    const water = calculateWaterMetrics(distanceCm);

    // 2) rain gauge
    const rain = this.rainGauge.sample(env.rainMmH, dtSimSec);

    // 3) flow sensor
    const flow = this.flowSensor.sample(env.flowMs);
    const heightM = water.heightCm / 100;
    const dischargeM3s = flow.speedMs * RIVER.channelWidthM * heightM;

    // 4) device health (slow random walks)
    const rssiTarget = networkState === 'offline' ? -100 : networkState === 'degraded' ? -82 : -58;
    this.rssi = clamp(this.rssi + (rssiTarget - this.rssi) * 0.25 + gaussian() * 1.2, -100, -40);
    this.batteryV = clamp(this.batteryV - 0.00002 + gaussian() * 0.0006, 3.6, 4.2);
    this.cpuTempC = clamp(36 + env.tempC * 0.2 + gaussian() * 0.4 + (networkState === 'online' ? 0 : 1.5), 30, 80);
    const freeHeapKb = Math.round(212 - (this.queue.length / this.queueLimit) * 40 + gaussian() * 1.5);

    log.push(
      `${t} [US]  echo=${echoTimeUs}us  dist=${distanceCm.toFixed(1)}cm  h=${water.heightCm.toFixed(1)}cm  level=${water.percentage.toFixed(1)}%  ${sensorStatus}`,
    );
    log.push(`${t} [RAIN] tips=${rain.tips}  intensity=${rain.intensityMmH.toFixed(1)}mm/h  total=${rain.accumulatedMm.toFixed(1)}mm`);
    log.push(`${t} [FLOW] pulses=${flow.pulseHz}Hz  speed=${flow.speedMs.toFixed(2)}m/s  Q~${dischargeM3s.toFixed(1)}m3/s`);

    const packet = {
      deviceId: this.deviceId,
      seq: this.seq,
      ts,
      simTimeSec: env.simTimeSec,
      water: {
        distanceCm: round(water.distanceCm, 1),
        heightCm: round(water.heightCm, 1),
        percentage: round(water.percentage, 1),
        echoTimeUs,
        rawSamplesCm: distances,
        validPings: valid.length,
        sensorStatus,
      },
      rain: {
        intensityMmH: round(rain.intensityMmH, 1),
        tips: rain.tips,
        accumulatedMm: round(rain.accumulatedMm, 2),
      },
      flow: {
        speedMs: round(flow.speedMs, 2),
        pulseHz: flow.pulseHz,
        pulsesPerM: PULSES_PER_M,
        dischargeM3s: round(dischargeM3s, 1),
      },
      device: {
        rssi: Math.round(this.rssi),
        batteryV: round(this.batteryV, 2),
        cpuTempC: round(this.cpuTempC, 1),
        freeHeapKb,
        uptimeS: this.uptimeS,
        airTempC: round(env.tempC, 1),
      },
      net: { state: networkState },
    };
    return { packet, log };
  }

  /**
   * Transport. Online: flush the queue then deliver. Degraded: ~40 % of sends
   * fail and are retried later. Offline: everything is queued in RAM.
   * Returns the packets that actually reached the "cloud" this tick.
   */
  transmit(packet, networkState, serialLog) {
    const t = stamp(this.uptimeS);
    const failed = networkState === 'offline' || (networkState === 'degraded' && Math.random() < 0.4);
    if (failed) {
      this.queue.push({ ...packet, buffered: true });
      if (this.queue.length > this.queueLimit) this.queue.shift();
      this.packetsBuffered += 1;
      serialLog.push(`${t} [MQTT] publish FAILED (${networkState}). Queued ${this.queue.length}/${this.queueLimit}`);
      return [];
    }
    const out = [...this.queue, packet];
    if (this.queue.length) serialLog.push(`${t} [MQTT] link up. Flushing ${this.queue.length} queued packets`);
    this.queue = [];
    this.packetsSent += out.length;
    serialLog.push(`${t} [MQTT] publish ${this.mqttTopic} seq=${packet.seq} OK (${Math.round(40 + Math.random() * 80)} ms)`);
    return out;
  }
}

