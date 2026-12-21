import { RIVER } from '../lib/constants';
import { gaussian } from '../lib/math';

/**
 * Virtual JSN-SR04T-style waterproof ultrasonic sensor.
 *
 * It does what the real part does: it fires a ping and returns the ECHO TIME
 * in microseconds. The ESP32 firmware (esp32Node.js) converts that to a
 * distance with the speed of sound, then to water height and percentage.
 */
export class UltrasonicSensor {
  constructor() {
    this.model = 'JSN-SR04T (simulated)';
    this.mountHeightCm = RIVER.sensorMountHeightCm;
    this.minRangeCm = 25; // blind zone
    this.maxRangeCm = 600;
    this.noiseSigmaCm = 0.15;
    this.spikeProbability = 0.03; // occasional bad echo (debris, rain drops)
    this.fault = 'none'; // none | stuck | noisy | disconnected
    this._stuckEcho = null;
  }

  setFault(fault) {
    this.fault = fault;
    this._stuckEcho = null;
  }

  /** Speed of sound in cm per microsecond at the given air temperature. */
  static speedOfSoundCmPerUs(tempC) {
    return ((331.3 + 0.606 * tempC) * 100) / 1e6;
  }

  /** distance = (echo time x speed of sound) / 2   (the pulse travels there and back) */
  static echoToDistanceCm(echoTimeUs, tempC) {
    return (echoTimeUs * UltrasonicSensor.speedOfSoundCmPerUs(tempC)) / 2;
  }

  /** One ping. `trueWaterHeightCm` is the real water height in the simulated river. */
  ping(trueWaterHeightCm, tempC) {
    if (this.fault === 'disconnected') {
      return { valid: false, echoTimeUs: 0, error: 'NO_ECHO' };
    }
    const c = UltrasonicSensor.speedOfSoundCmPerUs(tempC);
    const trueDistance = this.mountHeightCm - trueWaterHeightCm;
    let measured = trueDistance + gaussian() * this.noiseSigmaCm;

    if (this.fault === 'noisy') {
      measured = trueDistance + gaussian() * 18;
    } else if (this.fault === 'stuck') {
      if (this._stuckEcho == null) this._stuckEcho = Math.round((2 * trueDistance) / c);
      return { valid: true, echoTimeUs: this._stuckEcho, error: null };
    } else if (Math.random() < this.spikeProbability) {
      measured += (Math.random() > 0.5 ? 1 : -1) * (40 + Math.random() * 90);
    }

    if (measured < this.minRangeCm) return { valid: false, echoTimeUs: 0, error: 'TOO_CLOSE' };
    if (measured > this.maxRangeCm) return { valid: false, echoTimeUs: 0, error: 'OUT_OF_RANGE' };
    return { valid: true, echoTimeUs: Math.round((2 * measured) / c), error: null };
  }
}
