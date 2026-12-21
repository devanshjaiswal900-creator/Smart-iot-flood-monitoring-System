import { MONITORING_INTERVAL_SEC, SIM, getRiskLevel } from '../lib/constants';
import { FloodEnvironment, SCENARIOS } from '../simulation/environment';
import { AUTO_STAGES } from '../simulation/autoSequence';
import { PRESETS } from '../simulation/presets';
import { ESP32Node } from '../simulation/esp32Node';

/**
 * Telemetry service CONTRACT (what the UI depends on):
 *
 *   on('packets', cb)  -> cb(Packet[])      delivered telemetry (live or flushed from the node queue)
 *   on('serial',  cb)  -> cb(string[])      ESP32 serial-monitor lines
 *   on('state',   cb)  -> cb(ControlState)  operator control state
 *   on('reset',   cb)  -> cb()              simulation was reset
 *   start() / stop() / getHistory() / getState()
 *   controls: setScenario, startAuto, setLoop, setPaused, applyReadings, applyPreset,
 *             injectSurge, setSpeed, setSensorFault, setNetworkState, reset
 *
 * Modes (state.mode):
 *   'scenario' - natural physics following a weather scenario (default: normal)
 *   'auto'     - scripted flood event (AUTO_STAGES) driving the same physics
 *   'hold'     - exact operator values (quick scenarios / manual readings)
 *
 * A future FirebaseTelemetryService only has to implement the same contract.
 */
const monitoringFor = (riskId) => {
  const intervalSec = MONITORING_INTERVAL_SEC[riskId];
  return { intervalSec, label: riskId === 'critical' ? 'Continuous' : riskId === 'warning' ? 'Increased' : 'Standard' };
};

export class SimulatedTelemetryService {
  constructor() {
    this.listeners = { packets: new Set(), serial: new Set(), state: new Set(), reset: new Set() };
    this.env = new FloodEnvironment();
    this.node = new ESP32Node();
    this.history = [];
    this.timer = null;
    this._sinceSample = 0;
    this._riskId = 'normal';
    this._seq = { stageIndex: 0, progress: 0 };
    this.state = {
      running: false,
      paused: false,
      mode: 'scenario',
      scenarioId: 'normal',
      preset: null,
      speed: 1,
      sensorFault: 'none',
      networkState: 'online',
      queuedPackets: 0,
      monitoring: monitoringFor('normal'),
      sequence: this._sequenceState(false, false),
    };
    this._lastSampleTs = 0;
  }

  on(event, cb) {
    this.listeners[event].add(cb);
    return () => this.listeners[event].delete(cb);
  }

  _emit(event, payload) {
    this.listeners[event].forEach((cb) => cb(payload));
  }

  _setState(patch) {
    this.state = { ...this.state, ...patch };
    this._emit('state', this.state);
  }

  getState() {
    return this.state;
  }

  getHistory() {
    return [...this.history];
  }

  _sequenceState(active, loop) {
    const stage = AUTO_STAGES[this._seq.stageIndex];
    return {
      active,
      loop,
      stageIndex: this._seq.stageIndex,
      stageCount: AUTO_STAGES.length,
      stageLabel: stage.label,
      progress: Math.min(1, this._seq.progress / stage.steps),
    };
  }

  start() {
    if (this.timer) return;
    this._setState({ running: true });
    // first reading right away (unless one was just taken, e.g. React StrictMode restart)
    if (Date.now() - this._lastSampleTs > 500) {
      this.node.rainGauge.prime(this.env.rainMmH, SIM.simSecondsPerTick);
      this.refresh();
    }
    this.timer = setInterval(() => this._tick(), SIM.tickMs);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this._setState({ running: false });
  }

  _tick() {
    if (this.state.paused) return;
    this._cycle({ ts: Date.now(), silent: false });
  }

  // ---------- one physics tick, one sample every N ticks ----------
  _activeScenario() {
    if (this.state.mode === 'auto') return AUTO_STAGES[this._seq.stageIndex];
    return SCENARIOS[this.state.scenarioId];
  }

  _advanceSequence(speed) {
    this._seq.progress += speed;
    let stage = AUTO_STAGES[this._seq.stageIndex];
    if (this._seq.progress < stage.steps) return;
    this._seq.progress = 0;
    this._seq.stageIndex += 1;
    if (this._seq.stageIndex >= AUTO_STAGES.length) {
      if (this.state.sequence.loop) {
        this._seq.stageIndex = 0;
      } else {
        // event finished: continue as a normal-conditions scenario
        this._seq.stageIndex = AUTO_STAGES.length - 1;
        this._setState({ mode: 'scenario', scenarioId: 'normal', sequence: { ...this._sequenceState(false, false), progress: 1 } });
        return;
      }
    }
    stage = AUTO_STAGES[this._seq.stageIndex];
  }

  _cycle({ ts, silent }) {
    const speed = silent ? 1 : this.state.speed;
    const env = this.env.step({ scenario: this._activeScenario(), speed });
    if (this.state.mode === 'auto' && !silent) {
      this._advanceSequence(speed);
      if (this.state.mode === 'auto') this._setState({ sequence: this._sequenceState(true, this.state.sequence.loop) });
    }
    this._sinceSample += 1;
    if (this._sinceSample < MONITORING_INTERVAL_SEC[this._riskId]) return;
    this._publish(env, ts, silent, speed);
  }

  /** Sample the ESP32 and deliver whatever reaches the "cloud". */
  _publish(env, ts, silent, speed) {
    const { networkState } = this.state;
    const dtSimSec = SIM.simSecondsPerTick * speed * Math.max(1, this._sinceSample);
    this._sinceSample = 0;
    this._lastSampleTs = Date.now();
    const { packet, log } = this.node.sample(env, { dtSimSec, ts, networkState: silent ? 'online' : networkState });
    const delivered = this.node.transmit(packet, silent ? 'online' : networkState, log);

    // monitoring frequency follows the flood-risk category (water level only)
    if (packet.water.sensorStatus === 'OK' || packet.water.sensorStatus === 'NOISY') {
      this._riskId = getRiskLevel(packet.water.percentage).id;
    }

    if (delivered.length) {
      this.history.push(...delivered);
      if (this.history.length > SIM.historyLimit) this.history.splice(0, this.history.length - SIM.historyLimit);
    }
    if (silent) return;
    this._emit('serial', log);
    if (delivered.length) this._emit('packets', delivered);
    const patch = {};
    if (this.node.queue.length !== this.state.queuedPackets) patch.queuedPackets = this.node.queue.length;
    const mon = monitoringFor(this._riskId);
    if (mon.intervalSec !== this.state.monitoring.intervalSec) patch.monitoring = mon;
    if (Object.keys(patch).length) this._setState(patch);
  }

  /** Take a reading right now, without advancing time (used after operator actions). */
  refresh() {
    this._publish(this.env.snapshot(), Date.now(), false, this.state.speed);
  }

  // ---------- operator controls ----------
  _stopAuto() {
    this._seq = { stageIndex: 0, progress: 0 };
  }

  setScenario(id) {
    if (!SCENARIOS[id]) return;
    this.env.releaseHold();
    this._stopAuto();
    this._setState({ mode: 'scenario', scenarioId: id, preset: null, sequence: this._sequenceState(false, this.state.sequence.loop) });
  }

  /** Start the scripted flood event from the current river state. */
  startAuto({ loop } = {}) {
    this.env.releaseHold();
    this._stopAuto();
    this._setState({
      mode: 'auto',
      paused: false,
      preset: null,
      sequence: { ...this._sequenceState(true, loop ?? this.state.sequence.loop) },
    });
  }

  setLoop(loop) {
    this._setState({ sequence: { ...this.state.sequence, loop } });
  }

  setPaused(paused) {
    this._setState({ paused });
  }

  /**
   * Apply exact readings. Level, rainfall and flow are held, the ESP32 rain
   * gauge is primed and one sample is published immediately so the dashboard,
   * sensors, charts, risk classification and alerts all update at once.
   */
  applyReadings({ levelPct, rainMmH, flowMs }, presetId = null) {
    this._stopAuto();
    this.env.applyHold({ levelPct, rainMmH, flowMs });
    this.node.rainGauge.prime(rainMmH, SIM.simSecondsPerTick * this.state.speed);
    this._setState({ mode: 'hold', preset: presetId, sequence: this._sequenceState(false, this.state.sequence.loop) });
    this.refresh();
  }

  applyPreset(id) {
    const p = PRESETS[id];
    if (p) this.applyReadings({ levelPct: p.levelPct, rainMmH: p.rainMmH, flowMs: p.flowMs }, id);
  }

  setSpeed(speed) {
    this._setState({ speed });
  }

  injectSurge(cm) {
    this.env.injectDelta(cm);
    this.refresh();
  }

  setSensorFault(fault) {
    this.node.ultrasonic.setFault(fault);
    this._setState({ sensorFault: fault });
  }

  setNetworkState(networkState) {
    this._setState({ networkState });
  }

  reset() {
    this.env.reset();
    this.node.reset();
    this.node.ultrasonic.setFault('none');
    this.history = [];
    this._sinceSample = 0;
    this._riskId = 'normal';
    this._stopAuto();
    this._setState({
      paused: false, mode: 'scenario', scenarioId: 'normal', preset: null, speed: 1,
      sensorFault: 'none', networkState: 'online', queuedPackets: 0,
      monitoring: monitoringFor('normal'), sequence: this._sequenceState(false, false),
    });
    this._emit('reset');
    this.node.rainGauge.prime(this.env.rainMmH, SIM.simSecondsPerTick);
    this.refresh();
  }
}
