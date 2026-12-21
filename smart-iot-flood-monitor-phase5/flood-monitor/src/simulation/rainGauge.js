/**
 * Virtual tipping-bucket rain gauge. Each time the bucket collects 0.2794 mm
 * (0.011 in) it tips once and the ESP32 counts one pulse.
 */
export class RainGauge {
  constructor() {
    this.model = 'Tipping-bucket gauge, 0.2794 mm/tip (simulated)';
    this.mmPerTip = 0.2794;
    this.fault = 'none';
    this._carryMm = 0;
    this.totalTips = 0;
    this._window = []; // [{mm, sec}] for the rolling intensity
    this._smoothed = 0;
  }

  reset() {
    this._carryMm = 0;
    this.totalTips = 0;
    this._window = [];
    this._smoothed = 0;
  }

  /**
   * Simulation helper: when the operator applies new readings, pre-fill the
   * rolling window so the gauge reflects them immediately instead of averaging
   * slowly towards the new rate.
   */
  prime(rainMmH, dtSimSec) {
    this._window = Array.from({ length: 20 }, () => ({ mm: (rainMmH * dtSimSec) / 3600, sec: dtSimSec }));
    this._smoothed = rainMmH;
  }

  /** `rainMmH` is the true rain rate; `dtSimSec` the simulated seconds that passed. */
  sample(rainMmH, dtSimSec) {
    const carryBefore = this._carryMm;
    this._carryMm += (rainMmH * dtSimSec) / 3600;
    const tips = Math.floor(this._carryMm / this.mmPerTip);
    this._carryMm -= tips * this.mmPerTip;
    this.totalTips += tips;

    // The firmware interpolates the partly filled bucket, so the rolling
    // intensity does not jump by a whole tip (0.28 mm) at low rain rates.
    const mm = tips * this.mmPerTip + (this._carryMm - carryBefore);
    this._window.push({ mm, sec: dtSimSec });
    if (this._window.length > 20) this._window.shift();
    const windowMm = this._window.reduce((a, w) => a + w.mm, 0);
    const windowSec = this._window.reduce((a, w) => a + w.sec, 0);
    const raw = windowSec > 0 ? (windowMm / windowSec) * 3600 : 0;
    this._smoothed += (raw - this._smoothed) * 0.5;

    return {
      tips,
      intensityMmH: this._smoothed < 0.05 ? 0 : this._smoothed,
      accumulatedMm: this.totalTips * this.mmPerTip + this._carryMm,
    };
  }
}
