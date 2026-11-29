// ShipPath - the Meridian's track through the film as a pure function of time.
//
// Speed and rate of turn are authored as curves; build() integrates them once into a table, so pose(t) is a cheap
// deterministic lookup (seek-safe) and the ship's position is always the true integral of her speed.
//
//   new ShipPath({ speed(t) -> m/s, turnRate(t) -> rad/s, duration, x0 = 0, z0 = 0 })
//   pose(t, out = {}) -> { x, z, yaw, speed }     yaw = heading about +Y (0 = bow toward world +X, + turns to port)

const STEP = 1 / 60;

export class ShipPath {
  constructor({ speed, turnRate, duration, x0 = 0, z0 = 0 }) {
    const n = Math.ceil(duration / STEP) + 2;
    this._x = new Float64Array(n);
    this._z = new Float64Array(n);
    this._yaw = new Float64Array(n);
    this._v = new Float64Array(n);
    let x = x0;
    let z = z0;
    let yaw = 0;
    for (let i = 0; i < n; i++) {
      const t = i * STEP;
      const v = speed(t);
      this._x[i] = x;
      this._z[i] = z;
      this._yaw[i] = yaw;
      this._v[i] = v;
      // midpoint rule keeps the track smooth through the turn
      const ym = yaw + turnRate(t + STEP / 2) * STEP * 0.5;
      const vm = speed(t + STEP / 2);
      x += Math.cos(ym) * vm * STEP;
      z -= Math.sin(ym) * vm * STEP;
      yaw += turnRate(t + STEP / 2) * STEP;
    }
    this._n = n;
  }

  pose(t, out = {}) {
    const f = Math.min(Math.max(t / STEP, 0), this._n - 1.001);
    const i = Math.floor(f);
    const k = f - i;
    const mix = (a) => a[i] + (a[i + 1] - a[i]) * k;
    out.x = mix(this._x);
    out.z = mix(this._z);
    out.yaw = mix(this._yaw);
    out.speed = mix(this._v);
    return out;
  }
}
