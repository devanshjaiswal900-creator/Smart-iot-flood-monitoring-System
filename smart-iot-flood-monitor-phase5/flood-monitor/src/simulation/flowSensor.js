import { gaussian } from '../lib/math';

/**
 * Virtual Hall-effect paddle-wheel flow sensor. The wheel emits PULSES_PER_M
 * pulses for every metre of water that passes, so the ESP32 counts pulses over
 * one second and converts frequency back to speed.
 */
export const PULSES_PER_M = 100;

export class FlowSensor {
  constructor() {
    this.model = 'Hall-effect paddle wheel, 100 pulses/m (simulated)';
    this.fault = 'none';
  }

  sample(trueSpeedMs) {
    const hz = Math.max(0, Math.round(trueSpeedMs * PULSES_PER_M + gaussian() * 0.5));
    return { pulseHz: hz, speedMs: hz / PULSES_PER_M };
  }
}
