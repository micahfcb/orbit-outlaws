export function Logo() {
  return (
    <div className="wordmark" role="img" aria-label="Orbit Outlaws">
      <span className="orbit-word">
        ORBIT
        <svg viewBox="0 0 420 105" aria-hidden="true">
          <ellipse
            cx="111"
            cy="49"
            rx="110"
            ry="24"
            transform="rotate(-22 111 49)"
          />
        </svg>
      </span>
      <span className="outlaws-word">OUTLAWS</span>
      <span className="logo-streak" />
    </div>
  );
}
