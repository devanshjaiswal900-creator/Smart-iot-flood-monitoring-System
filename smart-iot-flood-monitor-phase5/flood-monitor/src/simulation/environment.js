import { RIVER, SIM } from '../lib/constants';
import { clamp, gaussian } from '../lib/math';

/** Scenarios the operator can trigger on the Flood Simulation page. */
export const SCENARIOS = {
  normal: {
    id: 'normal', label: 'Normal Conditions', targetRain: 1.5, drainBoost: 1,
    description: 'Dry weather, light drizzle. River stays well inside its banks.',
  },
  steady: {
    id: 'steady', label: 'Steady Rain', targetRain: 35, drainBoost: 1,
    description: 'Prolonged moderate rain. Level climbs into the YELLOW watch band.',
  },
  heavy: {
    id: 'heavy', label: 'Heavy Monsoon Rain', targetRain: 60, drainBoost: 1,
    description: 'Torrential rain. Level climbs through ORANGE towards the critical band.',
  },
  flash: {
    id: 'flash', label: 'Flash Flood / Cloudburst', targetRain: 110, drainBoost: 1,
    description: 'Extreme cloudburst. Rapid rise, river overtops capacity.',
  },
  recession: {
    id: 'recession', label: 'Recession (Drainage)', targetRain: 0, drainBoost: 1.7,
    description: 'Rain stops and the catchment drains. Level falls back to normal.',
  },
};

// Water balance per simulated step: dLevel = BASE + C * rain - D * level * drainBoost
const BASE_INFLOW = 3.3;
const RAIN_COEFF = 0.147;
const DRAIN_COEFF = 0.03;

export class FloodEnvironment {
  constructor() {
    this.reset();
  }

  reset() {
    this.waterHeightCm = 117;
    this.rainMmH = 1.5;
    this.tempC = 27;
    this.simTimeSec = 0;
    this._phase = Math.random() * Math.PI * 2;
    this.hold = null;
  }

  /**
   * Hold the river at exact operator values (quick scenarios / manual panel).
   * While held, level, rainfall and flow stay exactly as given.
   */
  applyHold({ levelPct, rainMmH, flowMs }) {
    const heightCm = clamp((levelPct / 100) * RIVER.maxCapacityCm, 0, RIVER.maxCapacityCm);
    this.hold = { heightCm, rainMmH: Math.max(0, rainMmH), flowMs: Math.max(0, flowMs) };
    this.waterHeightCm = heightCm;
    this.rainMmH = this.hold.rainMmH;
  }

  /** Go back to the natural rain -> level physics, continuing from the current state. */
  releaseHold() {
    this.hold = null;
  }

  /** Instantly add / remove water (surge injection from the UI). */
  injectDelta(cm) {
    if (this.hold) {
      this.hold.heightCm = clamp(this.hold.heightCm + cm, 0, RIVER.maxCapacityCm);
      this.waterHeightCm = this.hold.heightCm;
    } else {
      this.waterHeightCm = clamp(this.waterHeightCm + cm, 0, RIVER.maxCapacityCm);
    }
  }

  /** Advance the physical world by one tick (`speed` x 30 simulated seconds). */
  step({ scenario, speed }) {
    const target = scenario.targetRain;
    if (this.hold) {
      this.waterHeightCm = this.hold.heightCm;
      this.rainMmH = this.hold.rainMmH;
      this.simTimeSec += SIM.simSecondsPerTick * speed;
    }
    for (let i = 0; i < (this.hold ? 0 : speed); i += 1) {
      // rain intensity follows the target with inertia and gusts
      this.rainMmH += (target - this.rainMmH) * 0.08;
      if (this.rainMmH > 0.5) this.rainMmH *= 1 + gaussian() * 0.02;
      this.rainMmH = Math.max(0, this.rainMmH);

      const inflow = BASE_INFLOW + RAIN_COEFF * this.rainMmH;
      const outflow = DRAIN_COEFF * this.waterHeightCm * scenario.drainBoost;
      this.waterHeightCm = clamp(this.waterHeightCm + inflow - outflow, 0, RIVER.maxCapacityCm);
      this.simTimeSec += SIM.simSecondsPerTick;
    }
    this.tempC = 27 + 3 * Math.sin(this.simTimeSec / 5400 + this._phase) + gaussian() * 0.05;
    return this.snapshot();
  }

  /** Hidden "true" state of the world; the sensors only see this through noise. */
  snapshot() {
    const ratio = this.waterHeightCm / RIVER.maxCapacityCm;
    const flowMs = this.hold
      ? this.hold.flowMs
      : Math.max(0, 0.35 + 3.4 * ratio ** 1.1 + this.rainMmH * 0.004 + gaussian() * 0.04);
    return {
      waterHeightCm: this.waterHeightCm,
      rainMmH: this.rainMmH,
      flowMs,
      tempC: this.tempC,
      simTimeSec: this.simTimeSec,
    };
  }
}
