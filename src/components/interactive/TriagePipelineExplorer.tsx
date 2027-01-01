import { useState } from 'react';

type PipelinePhase =
  | 'IDLE'
  | 'DEDUPED'
  | 'RETRIEVED'
  | 'DIAGNOSED'
  | 'AWAITING_HITL'
  | 'EXECUTED'
  | 'REJECTED';

interface Scenario {
  id: string;
  label: string;
  service: string;
  alertName: string;
  errorCode: string;
  fingerprint: string;
  incidentId: string;
  ragCandidates: {
    runbook: string;
    denseRank: number;
    sparseRank: number;
    rrfScore: string;
  }[];
  diagnostics: string[];
  proposedTool: string;
  toolParams: string;
  idempotencyKey: string;
}

const SCENARIOS: Scenario[] = [
  {
    id: 'oom',
    label: 'Kubernetes OOMKilled (ExitCode 137)',
    service: 'order-processor',
    alertName: 'PodCrashLooping',
    errorCode: 'ExitCode 137 (OOMKilled)',
    fingerprint: 'sha256:d2e67a42b109',
    incidentId: 'INC-8A3F12CD',
    ragCandidates: [
      {
        runbook: 'RB-104: K8s OOMKilled ExitCode 137 Remediation',
        denseRank: 2,
        sparseRank: 1,
        rrfScore: '0.0325',
      },
      {
        runbook: 'RB-088: Container Memory Leak Investigation',
        denseRank: 1,
        sparseRank: 6,
        rrfScore: '0.0315',
      },
      {
        runbook: 'RB-211: Pod CrashLoopBackOff Generic Checklist',
        denseRank: 3,
        sparseRank: 4,
        rrfScore: '0.0315',
      },
    ],
    diagnostics: [
      'kubectl describe pod order-processor-7b6c5 -> Last State: Terminated (OOMKilled, ExitCode 137)',
      'prometheus memory_working_set_bytes = 512Mi / 512Mi limit (100% saturation)',
      'Root Cause Hypothesis: Traffic surge exceeded 512Mi worker ceiling; scale replicas + raise limit.',
    ],
    proposedTool: 'scale_service_replicas',
    toolParams: '{"deployment": "order-processor", "replicas": 4, "memory_limit": "768Mi"}',
    idempotencyKey: 'idem:9f41e8c0a21b',
  },
  {
    id: 'pg-pool',
    label: 'PostgreSQL Pool Saturation (SQLSTATE 53300)',
    service: 'checkout-api',
    alertName: 'DBConnectionPoolExhausted',
    errorCode: 'SQLSTATE 53300 (too_many_connections)',
    fingerprint: 'sha256:7b19c4e0f318',
    incidentId: 'INC-4C91E7AB',
    ragCandidates: [
      {
        runbook: 'RB-209: Postgres SQLSTATE 53300 Pool Saturation',
        denseRank: 2,
        sparseRank: 1,
        rrfScore: '0.0325',
      },
      {
        runbook: 'RB-112: RDS High CPU & Slow Query Triage',
        denseRank: 1,
        sparseRank: 8,
        rrfScore: '0.0311',
      },
      {
        runbook: 'RB-305: PgBouncer Idle Transaction Cleanup',
        denseRank: 4,
        sparseRank: 3,
        rrfScore: '0.0315',
      },
    ],
    diagnostics: [
      'pg_stat_activity -> 198/200 active connections (42 idle-in-transaction > 5m)',
      'checkout-api pod-3 holding leaked pool connections after upstream timeout',
      'Root Cause Hypothesis: Stale connection leak on checkout-api; rolling pod restart required.',
    ],
    proposedTool: 'restart_pod_deployment',
    toolParams: '{"deployment": "checkout-api", "strategy": "rolling", "max_unavailable": 1}',
    idempotencyKey: 'idem:3e8a71d9c504',
  },
];

export default function TriagePipelineExplorer() {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [phase, setPhase] = useState<PipelinePhase>('IDLE');
  const [suppressedCount, setSuppressedCount] = useState(0);
  const [replayCount, setReplayCount] = useState(0);
  const [streamEvents, setStreamEvents] = useState<string[]>([]);

  const scenario = SCENARIOS[scenarioIdx];

  const pushEvent = (msg: string) => {
    setStreamEvents((prev) => [...prev, msg]);
  };

  const resetAll = (nextIdx = scenarioIdx) => {
    setScenarioIdx(nextIdx);
    setPhase('IDLE');
    setSuppressedCount(0);
    setReplayCount(0);
    setStreamEvents([]);
  };

  const startIncident = (isStorm: boolean) => {
    setReplayCount(0);
    const suppressed = isStorm ? 7 : 0;
    setSuppressedCount(suppressed);

    const events = [
      `[T+0ms] POST /api/v1/incidents/webhook -> ${scenario.service} (${scenario.alertName})`,
      `[T+2ms] Redis SET ${scenario.fingerprint} NX EX 300 -> NEW INCIDENT (${scenario.incidentId})`,
    ];

    if (isStorm) {
      events.push(
        `[T+4ms] STORM SHIELD: 7 concurrent duplicate alerts suppressed (200 OK) -> ~28,000 LLM tokens saved`
      );
    }

    events.push(
      `[T+45ms] Hybrid RRF (pgvector + tsvector, k=60) -> Top match: ${scenario.ragCandidates[0].runbook}`
    );
    setStreamEvents(events);
    setPhase('RETRIEVED');
  };

  const runDiagnostics = () => {
    pushEvent(`[T+1.8s] Read-Only Tools -> ${scenario.diagnostics[0]}`);
    pushEvent(`[T+2.4s] Metrics -> ${scenario.diagnostics[1]}`);
    pushEvent(
      `[T+3.2s] SAFETY GATE: Proposed mutating tool "${scenario.proposedTool}" -> LangGraph interrupt_before triggered`
    );
    pushEvent(
      `[T+3.3s] PostgresSaver checkpoint persisted -> Streaming HITL approval request over WebSocket`
    );
    setPhase('AWAITING_HITL');
  };

  const handleDecision = (approved: boolean) => {
    if (approved) {
      pushEvent(`[HITL] POST /incidents/${scenario.incidentId}/approve -> APPROVED by oncall-sre`);
      pushEvent(
        `[EXEC] Redis Mutex acquired: SET lock:${scenario.idempotencyKey} NX EX 30 -> Executing ${scenario.proposedTool}`
      );
      pushEvent(`[EXEC] Remediation succeeded -> 24h idempotency receipt cached -> Status: RESOLVED`);
      setPhase('EXECUTED');
    } else {
      pushEvent(`[HITL] POST /incidents/${scenario.incidentId}/approve -> REJECTED by oncall-sre`);
      pushEvent(`[STATE] Checkpoint closed safely -> Escalated to human runbook queue (zero mutations)`);
      setPhase('REJECTED');
    }
  };

  const simulateDuplicateRetry = () => {
    const nextReplay = replayCount + 1;
    setReplayCount(nextReplay);
    pushEvent(
      `[RETRY #${nextReplay}] Duplicate execution request intercepted -> Returning 24h cached receipt {"replayed": true} (0 side effects)`
    );
  };

  const stages = [
    { key: 'DEDUP', label: '1. Redis SHA-256 Dedup', active: phase !== 'IDLE' },
    {
      key: 'RAG',
      label: '2. Hybrid RRF (k=60)',
      active: ['RETRIEVED', 'DIAGNOSED', 'AWAITING_HITL', 'EXECUTED', 'REJECTED'].includes(phase),
    },
    {
      key: 'HITL',
      label: '3. HITL Checkpoint Gate',
      active: ['AWAITING_HITL', 'EXECUTED', 'REJECTED'].includes(phase),
    },
    {
      key: 'EXEC',
      label: '4. Idempotent Execution',
      active: phase === 'EXECUTED',
    },
  ];

  return (
    <div className="surface-card overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{
              backgroundColor:
                phase === 'AWAITING_HITL'
                  ? 'var(--sim-warn)'
                  : phase === 'REJECTED'
                    ? 'var(--sim-err)'
                    : 'var(--accent)',
            }}
          />
          <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
            Stateful LangGraph Incident Triage & HITL Explorer
          </span>
        </div>

        <span className="font-mono text-xs text-[var(--accent)]">
          STATE: {phase}
        </span>
      </div>

      <div className="space-y-6 p-5 sm:p-6">
        {/* Scenario Picker + Action Controls */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] p-4 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">Scenario:</span>
            {SCENARIOS.map((sc, idx) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => resetAll(idx)}
                className="cursor-pointer rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors"
                style={{
                  borderColor: idx === scenarioIdx ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: idx === scenarioIdx ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: idx === scenarioIdx ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {sc.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => startIncident(false)}
              className="btn-primary cursor-pointer rounded-lg px-3.5 py-2 text-xs"
            >
              Ingest Alert
            </button>
            <button
              type="button"
              onClick={() => startIncident(true)}
              className="btn-secondary cursor-pointer rounded-lg px-3.5 py-2 text-xs"
            >
              Simulate Alert Storm (×8)
            </button>
            {phase !== 'IDLE' && (
              <button
                type="button"
                onClick={() => resetAll(scenarioIdx)}
                className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* 4-Stage Pipeline Indicator */}
        <div className="grid gap-2.5 sm:grid-cols-4">
          {stages.map((st) => (
            <div
              key={st.key}
              className="rounded-xl border px-3.5 py-3 font-mono text-xs transition-colors"
              style={{
                borderColor: st.active ? 'var(--accent-border)' : 'var(--border-subtle)',
                backgroundColor: st.active ? 'var(--accent-soft)' : 'var(--bg-code)',
                color: st.active ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              {st.label}
            </div>
          ))}
        </div>

        {/* Interactive Stage Inspector + WebSocket Stream */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Dynamic Stage Card */}
          <div className="space-y-4 lg:col-span-7">
            {phase === 'IDLE' && (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-code)] p-6 text-sm text-[var(--text-secondary)]">
                <p className="font-semibold text-[var(--text-primary)]">
                  Ready to triage <code className="font-mono text-[var(--accent)]">{scenario.service}</code>
                </p>
                <p className="mt-2 leading-relaxed">
                  Click <strong>Simulate Alert Storm (&times;8)</strong> to see Redis SHA-256 deduplication collapse
                  duplicate webhooks in &lt;2ms, Hybrid RRF retrieve the exact runbook for{' '}
                  <code className="font-mono text-[var(--accent)]">{scenario.errorCode}</code>, and LangGraph pause on a
                  mutating action for Human-in-the-Loop approval.
                </p>
              </div>
            )}

            {phase !== 'IDLE' && (
              <>
                {/* Hybrid RRF Ranking Table */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                      Hybrid RRF Retrieval (pgvector + tsvector, k=60)
                    </span>
                    {suppressedCount > 0 && (
                      <span
                        className="rounded px-2 py-0.5 font-mono text-[11px] font-semibold"
                        style={{ color: 'var(--sim-ok)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        {suppressedCount} duplicate alerts suppressed
                      </span>
                    )}
                  </div>

                  <div className="mt-3 space-y-2">
                    {scenario.ragCandidates.map((cand, i) => (
                      <div
                        key={cand.runbook}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 font-mono text-xs"
                        style={{
                          borderColor: i === 0 ? 'var(--accent-border)' : 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                        }}
                      >
                        <span
                          className={
                            i === 0
                              ? 'font-semibold text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }
                        >
                          #{i + 1} {cand.runbook}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          dense:#{cand.denseRank} · sparse:#{cand.sparseRank} ·{' '}
                          <strong className="text-[var(--accent)]">RRF {cand.rrfScore}</strong>
                        </span>
                      </div>
                    ))}
                  </div>

                  {phase === 'RETRIEVED' && (
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={runDiagnostics}
                        className="btn-primary cursor-pointer rounded-lg px-4 py-2 text-xs"
                      >
                        Run Read-Only Diagnostics & Evaluate Risk Gate →
                      </button>
                    </div>
                  )}
                </div>

                {/* HITL Checkpoint Interrupt Card */}
                {phase === 'AWAITING_HITL' && (
                  <div
                    className="rounded-xl border p-4"
                    style={{
                      borderColor: 'var(--sim-warn)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono text-xs font-bold uppercase"
                        style={{ color: 'var(--sim-warn)' }}
                      >
                        Paused at LangGraph HITL Interrupt (PostgresSaver)
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {scenario.incidentId}
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {scenario.diagnostics[2]}
                    </p>

                    <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 font-mono text-xs">
                      <div className="text-[var(--text-muted)]">PROPOSED MUTATING TOOL:</div>
                      <div className="mt-1 font-semibold text-[var(--accent)]">
                        {scenario.proposedTool}({scenario.toolParams})
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleDecision(true)}
                        className="btn-primary cursor-pointer rounded-lg px-4 py-2 text-xs"
                      >
                        Approve & Execute (POST /approve)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(false)}
                        className="cursor-pointer rounded-lg border px-4 py-2 font-mono text-xs font-semibold"
                        style={{
                          borderColor: 'var(--sim-err)',
                          color: 'var(--sim-err)',
                          backgroundColor: 'var(--bg-code)',
                        }}
                      >
                        Reject & Escalate
                      </button>
                    </div>
                  </div>
                )}

                {/* Idempotency Replay Tester */}
                {phase === 'EXECUTED' && (
                  <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-mono text-xs font-bold text-[var(--accent)]">
                          RESOLVED · Receipt Cached (24h TTL)
                        </div>
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          Key <code className="font-mono text-[var(--text-primary)]">{scenario.idempotencyKey}</code>{' '}
                          prevents duplicate mutations if a webhook or worker retries.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={simulateDuplicateRetry}
                        className="btn-secondary cursor-pointer rounded-lg px-3.5 py-2 font-mono text-xs"
                      >
                        Simulate Network Retry
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Live WebSocket Event Stream */}
          <div className="flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)] lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
              <span>WS /incidents/{scenario.incidentId}/stream</span>
              <span className="text-[var(--accent)]">LIVE</span>
            </div>

            <div className="h-[280px] overflow-y-auto p-3.5 font-mono text-[11px] leading-relaxed">
              {streamEvents.length === 0 ? (
                <div className="flex h-full items-center justify-center text-center text-[var(--text-muted)]">
                  Waiting for incoming alert webhook...
                </div>
              ) : (
                <div className="space-y-2">
                  {streamEvents.map((ev, i) => (
                    <div
                      key={i}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[var(--text-secondary)]"
                    >
                      {ev}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
