export default function LiveDot({ color = '#22c55e', active = true, size = 10 }) {
  return (
    <span className="relative inline-flex" style={{ width: size, height: size }}>
      {active && <span className="absolute inset-0 animate-ping2 rounded-full" style={{ background: color }} />}
      <span className="relative inline-block rounded-full" style={{ width: size, height: size, background: color, boxShadow: `0 0 10px ${color}` }} />
    </span>
  );
}
