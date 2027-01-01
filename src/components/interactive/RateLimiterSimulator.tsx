import { useEffect, useRef, useState } from 'react';

type CircuitState = 'CLOSED' | 'OPEN' | 'HALF-OPEN';

interface RequestLog {
  id: number;
  time: string;
  status: 200 | 429;
  mechanism: 'redis' | 'fallback';
  latencyMs: string;
  remaining: number;
  note: string;
}

export default function RateLimiterSimulator() {
  const [capacity, setCapacity] = useState(10);
  const [refillRate, setRefillRate] = useState(2);
  const [redisTokens, setRedisTokens] = useState(10);
  const [fallbackTokens, setFallbackTokens] = useState(6);
  const [redisOutage, setRedisOutage] = useState(false);
  const [circuitState, setCircuitState] = useState<CircuitState>('CLOSED');
  const [consecutiveFailures, setConsecutiveFailures] = useState(0);

  const [stats, setStats] = useState({
    allowed: 0,
    blocked: 0,
    fallbackCount: 0,
    lastLatency: '0.0',
  });
  const [logs, setLogs] = useState<RequestLog[]>([]);

  const seqRef = useRef(1);
  const burstTimersRef = useRef<number[]>([]);

  // Refs to keep rapid burst reads synchronized
  const stateRef = useRef({
    capacity,
    redisTokens,
    fallbackTokens,
    redisOutage,
    circuitState,
    consecutiveFailures,
  });

  stateRef.current = {
    capacity,
    redisTokens,
    fallbackTokens,
    redisOutage,
    circuitState,
    consecutiveFailures,
  };

  // Continuous token bucket refill loop (every 250ms)
  useEffect(() => {
    const tickMs = 250;
    const interval = window.setInterval(() => {
      const add = (refillRate * tickMs) / 1000;
      setRedisTokens((prev) => Math.min(capacity, Number((prev + add).toFixed(2))));
      const fallbackCap = Math.max(4, Math.ceil(capacity * 0.6));
      setFallbackTokens((prev) => Math.min(fallbackCap, Number((prev + add * 0.8).toFixed(2))));
    }, tickMs);
    return () => window.clearInterval(interval);
  }, [capacity, refillRate]);

  // Clear pending burst timers on unmount
  useEffect(() => {
    return () => {
      burstTimersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Auto-transition OPEN -> HALF-OPEN when Redis comes back online
  useEffect(() => {
    if (!redisOutage && circuitState === 'OPEN') {
      const timer = window.setTimeout(() => {
        setCircuitState('HALF-OPEN');
      }, 900);
      return () => window.clearTimeout(timer);
    }
  }, [redisOutage, circuitState]);

  const sendRequest = () => {
    const cur = stateRef.current;
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
    const reqId = seqRef.current++;

    let nextCircuit = cur.circuitState;
    let nextFailures = cur.consecutiveFailures;
    let mechanism: 'redis' | 'fallback' = 'redis';
    let latency = 0;
    let allowed = false;
    let remaining = 0;
    let note = 'Lua atomic eval OK';

    if (cur.circuitState === 'OPEN') {
      // Short-circuit straight to in-memory fallback (<1ms)
      mechanism = 'fallback';
      latency = Number((0.3 + Math.random() * 0.4).toFixed(1));
      if (cur.fallbackTokens >= 1) {
        const nextFb = Number((cur.fallbackTokens - 1).toFixed(2));
        setFallbackTokens(nextFb);
        stateRef.current.fallbackTokens = nextFb;
        allowed = true;
        remaining = Math.floor(nextFb);
        note = 'Circuit OPEN -> fast local fallback';
      } else {
        allowed = false;
        remaining = 0;
        note = 'Circuit OPEN -> local bucket empty';
      }
    } else if (cur.redisOutage) {
      // Redis unreachable while CLOSED or HALF-OPEN -> timeout + trip after 3 failures
      mechanism = 'fallback';
      latency = Number((182 + Math.random() * 24).toFixed(1));
      nextFailures = cur.consecutiveFailures + 1;
      if (nextFailures >= 3 || cur.circuitState === 'HALF-OPEN') {
        nextCircuit = 'OPEN';
        note = 'Redis timeout -> gobreaker TRIPPED (OPEN)';
      } else {
        note = `Redis timeout (${nextFailures}/3) -> fallback`;
      }

      if (cur.fallbackTokens >= 1) {
        const nextFb = Number((cur.fallbackTokens - 1).toFixed(2));
        setFallbackTokens(nextFb);
        stateRef.current.fallbackTokens = nextFb;
        allowed = true;
        remaining = Math.floor(nextFb);
      } else {
        allowed = false;
        remaining = 0;
      }
    } else {
      // Healthy Redis Cluster + Atomic Lua Token Bucket
      mechanism = 'redis';
      latency = Number((1.6 + Math.random() * 2.8).toFixed(1));
      if (cur.circuitState === 'HALF-OPEN') {
        nextCircuit = 'CLOSED';
        nextFailures = 0;
        note = 'Probe succeeded -> Circuit CLOSED';
      } else if (cur.consecutiveFailures > 0) {
        nextFailures = 0;
      }

      if (cur.redisTokens >= 1) {
        const nextRedis = Number((cur.redisTokens - 1).toFixed(2));
        setRedisTokens(nextRedis);
        stateRef.current.redisTokens = nextRedis;
        allowed = true;
        remaining = Math.floor(nextRedis);
      } else {
        allowed = false;
        remaining = 0;
        note = '429 throttled (Redis Lua token=0)';
      }
    }

    setCircuitState(nextCircuit);
    setConsecutiveFailures(nextFailures);
    stateRef.current.circuitState = nextCircuit;
    stateRef.current.consecutiveFailures = nextFailures;

    const latencyStr = latency.toFixed(1);
    setStats((prev) => ({
      allowed: prev.allowed + (allowed ? 1 : 0),
      blocked: prev.blocked + (allowed ? 0 : 1),
      fallbackCount: prev.fallbackCount + (mechanism === 'fallback' ? 1 : 0),
      lastLatency: latencyStr,
    }));

    setLogs((prev) => [
      {
        id: reqId,
        time: timeStr,
        status: allowed ? 200 : 429,
        mechanism,
        latencyMs: latencyStr,
        remaining,
        note,
      },
      ...prev.slice(0, 11),
    ]);
  };

  const fireBurst = () => {
    burstTimersRef.current.forEach((t) => window.clearTimeout(t));
    burstTimersRef.current = [];
    for (let i = 0; i < 12; i++) {
      const timer = window.setTimeout(() => sendRequest(), i * 75);
      burstTimersRef.current.push(timer);
    }
  };

  const handleReset = () => {
    burstTimersRef.current.forEach((t) => window.clearTimeout(t));
    burstTimersRef.current = [];
    setRedisOutage(false);
    setCircuitState('CLOSED');
    setConsecutiveFailures(0);
    setRedisTokens(capacity);
    setFallbackTokens(Math.max(4, Math.ceil(capacity * 0.6)));
    setStats({ allowed: 0, blocked: 0, fallbackCount: 0, lastLatency: '0.0' });
    setLogs([]);
  };

  const fallbackCap = Math.max(4, Math.ceil(capacity * 0.6));
  const activeTokens = circuitState === 'OPEN' || redisOutage ? fallbackTokens : redisTokens;
  const activeCap = circuitState === 'OPEN' || redisOutage ? fallbackCap : capacity;
  const fillPercent = Math.min(100, Math.round((activeTokens / activeCap) * 100));

  const circuitColor =
    circuitState === 'CLOSED'
      ? 'var(--sim-ok)'
      : circuitState === 'HALF-OPEN'
        ? 'var(--sim-warn)'
        : 'var(--sim-err)';

  return (
    <div className="surface-card dual-top-accent overflow-hidden rounded-2xl">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: circuitColor }}
          />
          <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
            Token Bucket & gobreaker Circuit Breaker Simulator
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="text-[var(--text-muted)]">CIRCUIT:</span>
          <span
            className="rounded-md border px-2 py-0.5 font-semibold"
            style={{
              color: circuitColor,
              borderColor: circuitColor,
              backgroundColor: 'var(--bg-code)',
            }}
          >
            {circuitState}
            {circuitState === 'CLOSED' && consecutiveFailures > 0
              ? ` (${consecutiveFailures}/3 fails)`
              : ''}
          </span>
        </div>
      </div>

      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-12">
        {/* Controls & Bucket Visual */}
        <div className="space-y-5 lg:col-span-6">
          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={sendRequest}
              className="btn-primary cursor-pointer rounded-lg px-4 py-2 text-xs"
            >
              Send Request (+1)
            </button>
            <button
              type="button"
              onClick={fireBurst}
              className="btn-secondary cursor-pointer rounded-lg px-4 py-2 text-xs"
            >
              Fire Burst (×12)
            </button>
            <button
              type="button"
              onClick={() => setRedisOutage((v) => !v)}
              className="cursor-pointer rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold transition-colors"
              style={{
                borderColor: redisOutage ? 'var(--sim-warn)' : 'var(--border-strong)',
                color: redisOutage ? 'var(--sim-warn)' : 'var(--text-primary)',
                backgroundColor: redisOutage ? 'var(--bg-code)' : 'var(--bg-surface)',
              }}
            >
              {redisOutage ? 'Restore Redis Cluster' : 'Simulate Redis Outage'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)] px-3 py-2 font-mono text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              Reset
            </button>
          </div>

          {/* Bucket Fill Visual */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] p-4">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="text-[var(--text-secondary)]">
                Active Store:{' '}
                <strong className="text-[var(--text-primary)]">
                  {circuitState === 'OPEN' || redisOutage
                    ? 'In-Memory Fallback Bucket'
                    : 'Redis Cluster (Atomic Lua)'}
                </strong>
              </span>
              <span className="font-bold text-[var(--teal)] tabular-nums">
                {Math.floor(activeTokens)} / {activeCap} tokens
              </span>
            </div>

            <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${fillPercent}%`,
                  backgroundColor:
                    circuitState === 'OPEN' || redisOutage ? 'var(--sim-warn)' : 'var(--teal)',
                }}
              />
            </div>

            {/* Discrete token pips */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Array.from({ length: activeCap }).map((_, i) => {
                const filled = i < Math.floor(activeTokens);
                return (
                  <span
                    key={i}
                    className="h-2.5 w-4 rounded-sm transition-colors duration-150"
                    style={{
                      backgroundColor: filled
                        ? circuitState === 'OPEN' || redisOutage
                          ? 'var(--sim-warn)'
                          : 'var(--teal)'
                        : 'var(--bg-elevated)',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Sliders */}
          <div className="grid gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2">
            <label className="block">
              <div className="flex justify-between font-mono text-xs text-[var(--text-secondary)]">
                <span>Bucket Capacity</span>
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">{capacity}</span>
              </div>
              <input
                type="range"
                min={5}
                max={20}
                value={capacity}
                onChange={(e) => {
                  const nextCap = Number(e.target.value);
                  setCapacity(nextCap);
                  setRedisTokens((t) => Math.min(nextCap, t));
                }}
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </label>

            <label className="block">
              <div className="flex justify-between font-mono text-xs text-[var(--text-secondary)]">
                <span>Refill Rate</span>
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {refillRate} tok/s
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                value={refillRate}
                onChange={(e) => setRefillRate(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </label>
          </div>

          {/* Telemetry Counters */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3">
              <div className="font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--sim-ok)' }}>
                {stats.allowed}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">200 Allowed</div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3">
              <div className="font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--sim-err)' }}>
                {stats.blocked}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">429 Throttled</div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3">
              <div className="font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--sim-warn)' }}>
                {stats.fallbackCount}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">Fallback Hits</div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3">
              <div className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                {stats.lastLatency}ms
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">Last Latency</div>
            </div>
          </div>
        </div>

        {/* Live Request & Header Stream */}
        <div className="flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
            <span>LIVE REQUEST STREAM</span>
            <span>X-RateLimit-Limit: {activeCap}</span>
          </div>

          <div className="h-[300px] overflow-y-auto p-3 font-mono text-xs">
            {logs.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-[var(--text-muted)]">
                <p>Click &ldquo;Fire Burst (&times;12)&rdquo; to test throttling,</p>
                <p>then toggle &ldquo;Simulate Redis Outage&rdquo; to watch gobreaker trip after 3 timeouts.</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--text-muted)]">{entry.time}</span>
                      <span
                        className="rounded px-1.5 py-0.5 font-bold"
                        style={{
                          color: entry.status === 200 ? 'var(--sim-ok)' : 'var(--sim-err)',
                          backgroundColor: 'var(--bg-code)',
                        }}
                      >
                        {entry.status}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] uppercase"
                        style={{
                          color:
                            entry.mechanism === 'redis' ? 'var(--teal)' : 'var(--sim-warn)',
                          backgroundColor: 'var(--bg-code)',
                        }}
                      >
                        {entry.mechanism}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px]">
                      <span className="text-[var(--text-secondary)]">{entry.note}</span>
                      <span className="text-[var(--text-primary)] tabular-nums">
                        {entry.latencyMs}ms
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
