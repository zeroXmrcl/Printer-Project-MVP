"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LiveView } from "@printcast/contracts";
import type { BoardJob, BoardSnapshot } from "../lib/store";
import { cinemaHud, printing } from "../lib/cinema-hud";
import { snapshotThumbSrc } from "../lib/snapshot-thumb";
import { BRAND } from "./chrome";
import { PrinterCam } from "./widgets/printer-cam";
import { StillSheet } from "./widgets/still-sheet";

const SPEEDS = [
  { level: 1, name: "Silent", magnitude: 50 },
  { level: 2, name: "Standard", magnitude: 100 },
  { level: 3, name: "Sport", magnitude: 124 },
  { level: 4, name: "Ludicrous", magnitude: 166 },
];
const LEVELS = ["A", "B", "C", "D", "E"] as const;

export function LiveBoard({ initial }: { initial: BoardSnapshot }) {
  const [board, setBoard] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cinemaRef = useRef<HTMLDivElement>(null);
  const live = board.live;
  const tone = airTone(live.airflow);

  useEffect(() => {
    const source = new EventSource("/api/live");
    const onLive = (event: Event) => {
      const data = (event as MessageEvent).data;
      if (!data || data === "null") return;
      setBoard(JSON.parse(data) as BoardSnapshot);
    };
    source.addEventListener("live", onLive);
    return () => source.close();
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduceMotion(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const syncMast = () => {
      const mast = document.querySelector(".cinema-home .mast");
      const headerHeight = mast instanceof HTMLElement ? mast.getBoundingClientRect().height : 0;
      const view = window.innerHeight || 0;
      root.classList.toggle("cinema-sheet", window.scrollY >= view - headerHeight);
    };
    syncMast();
    window.addEventListener("scroll", syncMast, { passive: true });
    window.addEventListener("resize", syncMast);
    return () => {
      window.removeEventListener("scroll", syncMast);
      window.removeEventListener("resize", syncMast);
      root.classList.remove("cinema-sheet");
    };
  }, []);

  useEffect(() => {
    const el = cinemaRef.current;
    if (!el || reduceMotion) {
      if (el) {
        el.style.opacity = "1";
        el.style.filter = "none";
      }
      return;
    }
    let current = 0;
    let target = 0;
    let frame = 0;
    const paint = () => {
      current += (target - current) * 0.16;
      if (Math.abs(target - current) < 0.004) current = target;
      el.style.opacity = String(1 - current);
      el.style.filter = current < 0.008 ? "none" : `blur(${(current * 18).toFixed(2)}px)`;
      frame = current === target ? 0 : requestAnimationFrame(paint);
    };
    const onScroll = () => {
      target = Math.min(1, Math.max(0, window.scrollY / (window.innerHeight || 1)));
      if (!frame) frame = requestAnimationFrame(paint);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [reduceMotion]);

  const percent = live.percent === null ? null : Math.max(0, Math.min(100, Math.round(live.percent)));
  const age = live.ageMs === null ? "-" : `${Math.round(live.ageMs / 1000)}s`;
  const pushall = live.pushallAt
    ? new Date(live.pushallAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    : "-";
  const slot = slotMark(live);
  const step = statusStep(live);
  const active = printing(live.state);
  const stale = live.ageMs !== null && live.ageMs > 15_000;
  const drying = live.ams.drying === true;
  const finished = percent === 100;
  const hideJob = drying && !board.amsOwnSupply;
  const cameraVisible = board.alwaysShowCamera || active;
  const hud = cinemaHud({
    state: live.state,
    filename: live.filename,
    percent: live.percent,
    layer: live.layer,
    totalLayers: live.totalLayers,
    stageLabel: live.stageLabel,
    remainingLabel: live.remainingLabel,
    cameraVisible,
    streamUrl: live.cameraUrl,
    chamberC: live.temps.chamber.actual,
  });
  const printKey = board.jobs
    .filter(isGalleryPrint)
    .map((job) => [job.id, job.still, job.filename ?? "", job.result, job.openedAt, job.closedAt].join("\t"))
    .join("\n");
  const prints = useMemo(() => board.jobs.filter(isGalleryPrint), [printKey]);
  const selected = prints.find((job) => job.id === selectedId) ?? null;

  return (
    <>
    <div className="cinema">
      <div className="cinema-frame" ref={cinemaRef}>
        <PrinterCam
          url={live.cameraUrl}
          visible={cameraVisible}
          unavailableMessage={hud.kind === "offline" ? "Camera offline" : hud.kind === "finished" ? "Print complete" : "Printer idle"}
          hud={(
            <div className="cam-hud" role="group" aria-label="Camera status">
              {stale ? <span className="cam-hud-pill stale">Link stale</span> : null}
              {live.door === "open" ? (
                <span className="cam-hud-pill" title="Door open">
                  <svg className="door" viewBox="0 0 14 18" aria-hidden="true"><path d="M2 1h7l3 3v13H2z" strokeWidth="1.4" /><circle cx="8" cy="10" r="1" /></svg>
                  Door
                </span>
              ) : null}
              <span className="cam-hud-pill" title={live.wifi ?? "Wi-Fi"}>
                <WifiMark signal={live.wifi} />
                <span>{live.wifi ?? "-"}</span>
              </span>
            </div>
          )}
        />
        <StreamHud live={live} hud={hud} />
        <a className="cinema-skip" href="#dashboard">Dashboard</a>
      </div>
    </div>
    <div className="board-sheet" id="dashboard">
    <div className="studio">
      <h1 className="visually-hidden">{BRAND}</h1>

      <section className="stage">
        {hideJob ? <Drying live={live} remainingRatio={board.dryRemainingRatio} /> : (
          <div className="job-strip">
            <div className="job-main">
              <div className={finished ? "file-thumb done" : active ? "file-thumb spin" : "file-thumb"} aria-hidden="true">
                {finished ? <svg className="job-check" viewBox="0 0 22 22"><path d="M5 11.5 9 15.5 17 7" /></svg> : null}
              </div>
              <div>
                <div className="job-file">{live.filename ?? (active || finished ? "No file" : "Printer idle")}</div>
                <div className="muted">{finished ? "Finished" : active ? `${live.remainingLabel ? `about ${live.remainingLabel}` : ""}${live.etaLabel ? `${live.remainingLabel ? " · " : ""}ends ${live.etaLabel}` : ""}` : "No job on the plate"}</div>
                <JobQuietLine live={live} active={active} />
              </div>
              <b className={finished ? "job-pct done" : "job-pct"}>{percent === null ? (active || finished ? "-" : "Idle") : `${percent}%`}</b>
            </div>
            {percent !== null && (live.showBar || finished) ? <div className="bar"><i style={{ width: `${percent}%` }} /></div> : null}
          </div>
        )}
        {drying && board.amsOwnSupply ? <Drying live={live} remainingRatio={board.dryRemainingRatio} /> : null}
      </section>

      <section className="cluster" aria-label="Printer instruments">
        <div className="cluster-temps">
          <div className="cluster-cell">
            <div className="kicker">Nozzle</div>
            <div className="read">{num(live.temps.nozzle.actual)}<small>/{num(live.temps.nozzle.target)}°C</small></div>
          </div>
          <div className="cluster-cell">
            <div className="kicker">Bed</div>
            <div className="read">{num(live.temps.bed.actual)}<small>/{num(live.temps.bed.target)}°C</small></div>
          </div>
          <div className="cluster-cell">
            <div className="kicker">Chamber</div>
            <div className="read">{num(live.temps.chamber.actual)}<small>°C</small></div>
          </div>
        </div>
        <div className="cluster-split">
          <div className="cluster-cell">
            <div className="kicker">Fans</div>
            <div className="fanline">
              <Fan name="Part" value={live.fans.part} />
              <Fan name="Aux" value={live.fans.aux} />
              <Fan name="Heatbreak" value={live.fans.heatbreak} />
              {live.fans.aux2 !== null ? <Fan name="Fan 2" value={live.fans.aux2} /> : null}
            </div>
          </div>
          <div className="cluster-cell">
            <div className="kicker">Energy</div>
            <div className="speed-read">{live.energy.watts === null ? "-" : <>{live.energy.watts}<small>W</small></>}</div>
            {board.kwh !== null ? <div className="home-kwh">{(board.kwh / 1000).toFixed(2)} kWh this job</div> : null}
          </div>
        </div>
        <div className="cluster-split">
          <div className="cluster-cell">
            <div className="kicker">Speed</div>
            <div className="speed-read">{live.speed.magnitude ?? "-"}<small>{live.speed.name ?? ""}</small></div>
            <div className="speed-rail">
              {SPEEDS.map((mode) => (
                <div key={mode.level} className={speedOn(live, mode) ? "on" : undefined}>
                  <b />
                  <span>{mode.name}</span>
                </div>
              ))}
            </div>
          </div>
          <div className={`cluster-cell air-widget${tone ? ` ${tone}` : ""}`}>
            <div className="kicker">Air</div>
            <div className="speed-name">{live.airflow ?? "-"}</div>
            {tone ? (
              <div className="air-stage" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <h2 className="section-label">Filament</h2>
      <section className="panel pad">
        <div className="ams-head">
          <div className="ams-title">AMS-A</div>
          <div className="ams-meta">
            {percentNative(live.ams.model) && !board.showAmsGrade ? null : (
              <div className="levels" aria-label={live.ams.grade ? `Humidity level ${live.ams.grade}` : "Humidity level"}>
                {LEVELS.map((level) => (
                  <span key={level} className={live.ams.grade === level ? "now" : undefined} style={{ ["--lv" as string]: `var(--hum-${level.toLowerCase()})` }}>{level}</span>
                ))}
              </div>
            )}
            <div className={`hum${humidityTone(live.ams.humidityPercent)}`}>
              <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true"><path d="M6 0 C6 0 0 7 0 10 a6 6 0 0 0 12 0 C12 7 6 0 6 0z" fill="currentColor" /></svg>
              {" "}{live.ams.humidityPercent === null ? "- RH" : `${Math.round(live.ams.humidityPercent)}% RH`}
              {live.ams.temperatureC !== null ? ` · ${Math.round(live.ams.temperatureC)}°C` : ""}
            </div>
            <div className="status-pill" aria-label={`Status ${step}`}>
              <span className={step === "off" ? "now" : undefined} style={{ ["--lv" as string]: "var(--faint)" }}>Off</span>
              <span className={step === "idle" ? "now" : undefined} style={{ ["--lv" as string]: "var(--ok)" }}>Idle</span>
              <span className={step === "slot" ? `now${lightInk(slot.color) ? "" : " light"}` : undefined} style={{ ["--lv" as string]: slot.color }}>{slot.label}</span>
              <span className={live.ams.drying === true ? "now" : undefined} style={{ ["--lv" as string]: "var(--heat)" }}>Drying</span>
            </div>
          </div>
        </div>
        <div className="reel-row">
          {live.ams.slots.map((item, index) => (
            <div className={item.active ? "reel on" : "reel"} key={item.id || index}>
              <div className="reel-state">{item.type ?? "Empty"}</div>
              <Reel color={item.color} label={`A${index + 1}`} />
              <div className="reel-rem">{item.remain === null ? "-" : `${Math.round(item.remain)}%`}</div>
            </div>
          ))}
          <div className={live.ams.external?.active ? "reel on" : "reel"}>
            <div className="reel-state">{live.ams.external?.type ?? "External"}</div>
            <Reel color={live.ams.external?.color ?? null} label="EXT" dashed={!live.ams.external?.type} />
            <div className="reel-rem">{live.ams.external == null || live.ams.external.remain === null ? "no RFID" : `${Math.round(live.ams.external.remain)}%`}</div>
          </div>
        </div>
      </section>

      <h2 className="section-label">Health</h2>
      <section className="panel pad">
        {live.hms.map((item) => (
          <a className="hms" key={item.code} href={item.wikiUrl} target="_blank" rel="noreferrer"><b>{item.code}</b>{item.message}</a>
        ))}
        <dl className="pairs">
          <div className="pair"><dt>Print error</dt><dd>{live.printError === null ? "None" : live.printError}</dd></div>
          <div className="pair"><dt>Wi-Fi</dt><dd>{live.wifi ?? "-"}</dd></div>
          <div className="pair"><dt>MQTT age</dt><dd>{age}</dd></div>
          <div className="pair"><dt>Last pushall</dt><dd>{pushall}</dd></div>
        </dl>
      </section>

      <h2 className="section-label">Prints</h2>
      <section className="panel">
        {prints.length === 0 ? (
          <div className="empty"><p>No finished stills yet. A snapshot appears here when a job ends with a frame.</p></div>
        ) : (
          <StillSheet
            items={prints.map((job) => ({
              id: job.id,
              src: snapshotThumbSrc(`/api/media/${job.still}`),
              title: job.filename ?? "Untitled",
              caption: plateCaption(job, true),
            }))}
            onSelect={setSelectedId}
          />
        )}
      </section>

      {board.photos.length > 0 ? (
        <>
          <h2 className="section-label">Printer</h2>
          <section className="panel pad">
            <div className="kicker">Photos</div>
            <div className="frames">
              {board.photos.map((photo) => (
                <figure key={photo.name}>
                  <img src={photo.url} alt="" width={320} height={180} loading="lazy" />
                  <figcaption>{photo.name}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        </>
      ) : null}
      {selected?.still ? (
        <div className="print-pop-veil" onClick={() => setSelectedId(null)}>
          <div
            className="print-pop"
            role="dialog"
            aria-modal="true"
            aria-label={selected.filename ?? "Print"}
            onClick={(event) => event.stopPropagation()}
          >
            <img src={`/api/media/${selected.still}`} alt="" />
            <div className="print-pop-body">
              <div className="print-pop-head">
                <b>{selected.filename ?? "Untitled"}</b>
                <button ref={closeRef} type="button" onClick={() => setSelectedId(null)}>Close</button>
              </div>
              <p className={plateTone(selected.result)}>{plateCaption(selected, true)}</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
    </div>
    </>
  );
}

function Dial({ label, value, unit, fraction }: { label: string; value: string; unit: string; fraction: number }) {
  const r = 46;
  const turn = 2 * Math.PI * r;
  const amount = Math.max(0, Math.min(1, fraction)) * turn;
  const ticks = Array.from({ length: 48 }, (_, index) => {
    const angle = (index / 48) * Math.PI * 2 - Math.PI / 2;
    return (
      <line
        key={index}
        x1={60 + Math.cos(angle) * 36}
        y1={60 + Math.sin(angle) * 36}
        x2={60 + Math.cos(angle) * 43}
        y2={60 + Math.sin(angle) * 43}
        stroke="#fff"
        strokeWidth="0.8"
      />
    );
  });
  return (
    <svg className="dial" viewBox="0 0 120 120" aria-hidden="true">
      {ticks}
      <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="1.1" />
      <circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeDasharray={`${amount} ${turn}`}
        transform="rotate(-90 60 60)"
      />
      <text className="dial-label" x="60" y="50" textAnchor="middle">{label}</text>
      <text className="dial-value" x="60" y="72" textAnchor="middle">{value}</text>
      <text className="dial-unit" x="60" y="86" textAnchor="middle">{unit}</text>
    </svg>
  );
}

function StreamHud({ live, hud }: { live: LiveView; hud: ReturnType<typeof cinemaHud> }) {
  const progress = hud.percent === null ? 0 : hud.percent / 100;
  return (
    <div className="cam-overlay" data-kind={hud.kind}>
      {hud.showMetrics ? (
        <section className="cam-panel">
          <div className="cam-metrics">
            <div><span>Bed</span><b>{num(live.temps.bed.actual)}°</b></div>
            <div><span>Chamber</span><b>{num(live.temps.chamber.actual)}°</b></div>
            <div><span>Speed</span><b>{live.speed.magnitude ?? "-"}</b></div>
            <div><span>Air</span><b>{live.airflow ?? "-"}</b></div>
          </div>
        </section>
      ) : null}
      <div className="cam-overlay-row">
        <section className="cam-panel">
          <p className="cam-kicker">{hud.kicker}</p>
          <div className="cam-title-row">
            <p className="cam-title">{hud.title}</p>
            {hud.percent !== null && hud.showBar ? <p className="cam-pct">{hud.percent}%</p> : null}
          </div>
          <p className="cam-meta">{hud.meta}</p>
          {hud.showBar && hud.percent !== null ? (
            <div
              className="cam-bar"
              role="progressbar"
              aria-valuenow={hud.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Print progress"
            >
              <i style={{ width: `${hud.percent}%` }} />
            </div>
          ) : null}
        </section>
        {hud.showDials ? (
          <section className="cam-panel cam-dials">
            <Dial label="PROGRESS" value={hud.percent === null ? "-" : String(hud.percent)} unit="%" fraction={progress} />
            <Dial label="NOZZLE" value={num(live.temps.nozzle.actual)} unit="°C" fraction={(live.temps.nozzle.actual ?? 0) / 300} />
          </section>
        ) : null}
      </div>
    </div>
  );
}

function isGalleryPrint(job: BoardJob): job is BoardJob & { still: string } {
  return job.closedAt !== null && typeof job.still === "string" && job.still.length > 0;
}

function plateTone(result: string): string {
  const name = result.toUpperCase();
  if (name === "FINISH") return "ok";
  if (name === "FAILED") return "bad";
  return "";
}

function plateCaption(job: { result: string; openedAt: number; closedAt: number | null }, full: boolean): string {
  const result = titleCase(job.result);
  const length = printLength(job.openedAt, job.closedAt ?? Date.now());
  if (!full && result.toLowerCase() === "finish") return length;
  return `${result} · ${length}`;
}

function printLength(start: number, end: number): string {
  const whole = Math.max(0, Math.round((end - start) / 60_000));
  const hours = Math.floor(whole / 60);
  const mins = whole % 60;
  if (hours <= 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

function titleCase(value: string): string {
  return value ? value.charAt(0) + value.slice(1).toLowerCase() : "-";
}

const DRY_RING = 2 * Math.PI * 24;

function Drying({ live, remainingRatio }: { live: LiveView; remainingRatio: number | null }) {
  const minutes = live.ams.dryRemainingMin;
  const humidity = live.ams.humidityPercent;
  const ratio = remainingRatio === null ? 0 : Math.min(1, Math.max(0, remainingRatio));
  const left = Math.round(ratio * 100);
  const program = dryProgramLine(live);
  return (
    <div className="dry-strip">
      <div className="dry-top">
        <div>
          <div className="kicker">Drying</div>
          <div className="dry-time">{minutes === null ? "-" : dryLabel(minutes)}<small>left</small></div>
          {program ? <div className="muted dry-program">{program}</div> : null}
        </div>
        <svg className="dry-heat" viewBox="0 0 64 64" role="img" aria-label={`${left}% of this dry cycle left`}>
          <circle className="track" cx="32" cy="32" r="24" fill="none" strokeWidth="4" />
          <circle className="left" cx="32" cy="32" r="24" fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={DRY_RING} strokeDashoffset={DRY_RING * (1 - ratio)} transform="rotate(-90 32 32)" />
        </svg>
      </div>
      <div className="dry-stats">
        <div><span>Temperature</span><b>{live.ams.temperatureC === null ? "-" : Math.round(live.ams.temperatureC)}<small>°C</small></b></div>
        <div><span>Humidity</span><b>{humidity === null ? "-" : `${Math.round(humidity)}% RH`}</b></div>
      </div>
    </div>
  );
}

function dryProgramLine(live: LiveView): string | null {
  const filament = live.ams.dryFilament;
  const temp = live.ams.dryTemperatureC;
  const hours = live.ams.dryDurationHours;
  const bits: string[] = [];
  if (filament) bits.push(filament);
  if (temp !== null && hours !== null) bits.push(`${Math.round(temp)}°C for ${formatProgramHours(hours)}`);
  else if (temp !== null) bits.push(`${Math.round(temp)}°C`);
  else if (hours !== null) bits.push(formatProgramHours(hours));
  return bits.length > 0 ? bits.join(" · ") : null;
}

function formatProgramHours(hours: number): string {
  return `${hours} h`;
}

function dryLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours <= 0) return `${rest}m`;
  return `${hours}h ${rest}m`;
}

function JobQuietLine({ live, active }: { live: LiveView; active: boolean }) {
  const idle = live.state === "IDLE" || live.state === "UNKNOWN";
  const stage = live.stageLabel && live.stageLabel !== "-" ? live.stageLabel : null;
  const hasLayer = live.layer !== null;
  if (idle || (!active && !hasLayer && !stage) || (!hasLayer && !stage)) return null;

  const parts: ReactNode[] = [];
  if (live.layer !== null && live.totalLayers !== null) {
    parts.push(`Layer ${live.layer} / ${live.totalLayers}`);
  } else if (live.layer !== null) {
    parts.push(`Layer ${live.layer}`);
  }
  if (stage) parts.push(stage);

  const change = live.ams.filamentChange;
  if (change) {
    parts.push(
      <>
        <span style={{ color: change.from.color ?? undefined }}>{change.from.label}</span>
        {" → "}
        <span style={{ color: change.to.color ?? undefined }}>{change.to.label}</span>
      </>,
    );
  }

  if (parts.length === 0) return null;
  return (
    <div className="muted job-quiet">
      {parts.map((part, index) => (
        <span key={index}>
          {index > 0 ? " · " : null}
          {part}
        </span>
      ))}
    </div>
  );
}

function Fan({ name, value }: { name: string; value: number | null }) {
  const speed = value ?? 0;
  const lit = speed <= 0 ? 0 : speed < 40 ? 1 : speed < 80 ? 2 : 3;
  const blade = (index: number) => (index < lit ? (speed >= 70 ? "fan-hi" : "fan-mid") : "fan-off");
  return (
    <div className="fan">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
        <circle className="fan-hub" cx="16" cy="16" r="3" />
        <path className={blade(0)} d="M16 16 L16 4 A8 8 0 0 1 26 12 Z" />
        <path className={blade(1)} d="M16 16 L28 20 A8 8 0 0 1 18 28 Z" />
        <path className={blade(2)} d="M16 16 L6 24 A8 8 0 0 1 6 10 Z" />
      </svg>
      <div><div className="muted">{name}</div><b>{value === null ? "-" : Math.round(value)}</b></div>
    </div>
  );
}

function WifiMark({ signal }: { signal: string | null }) {
  const match = signal?.match(/-?\d+/);
  const dbm = match ? Number(match[0]) : null;
  const bars = dbm === null ? 0 : dbm >= -50 ? 4 : dbm >= -60 ? 3 : dbm >= -67 ? 2 : dbm >= -75 ? 1 : 0;
  return (
    <svg className="wifi" viewBox="0 0 24 24" aria-hidden="true">
      <path className={bars >= 4 ? "wifi-on" : "wifi-off"} d="M3.2 9.2a13 13 0 0 1 17.6 0" fill="none" strokeWidth="2" strokeLinecap="round" />
      <path className={bars >= 3 ? "wifi-on" : "wifi-off"} d="M6.4 12.4a8.2 8.2 0 0 1 11.2 0" fill="none" strokeWidth="2" strokeLinecap="round" />
      <path className={bars >= 2 ? "wifi-on" : "wifi-off"} d="M9.5 15.5a3.6 3.6 0 0 1 5 0" fill="none" strokeWidth="2" strokeLinecap="round" />
      <circle className={bars >= 1 ? "wifi-dot-on" : "wifi-dot-off"} cx="12" cy="19" r="1.5" />
    </svg>
  );
}

function Reel({ color, label, dashed }: { color: string | null; label: string; dashed?: boolean }) {
  return (
    <svg
      className={dashed ? "reel-svg dashed" : "reel-svg"}
      viewBox="0 0 80 96"
      width="72"
      height="86"
      aria-hidden="true"
      style={{ ["--reel" as string]: color ?? "var(--faint)" }}
    >
      <circle cx="36" cy="50" r="28" fill="var(--line)" />
      <circle className="disc" cx="30" cy="48" r="28" />
      <circle className="hub" cx="30" cy="48" r="10" />
      <text x="30" y="52" textAnchor="middle">{label}</text>
    </svg>
  );
}

function percentNative(model: string | null): boolean {
  return model === "AMS 2 Pro" || model === "AMS HT";
}

function humidityTone(percent: number | null): string {
  if (percent === null) return "";
  if (percent <= 20) return " hum-a";
  if (percent <= 30) return " hum-b";
  if (percent <= 40) return " hum-c";
  return " hum-d";
}

function statusStep(live: LiveView): "off" | "idle" | "slot" | "drying" {
  if (live.ams.drying === true) return "drying";
  if (live.ams.slots.some((slot) => slot.active) || live.ams.external?.active) return "slot";
  if (live.ams.present) return "idle";
  return "off";
}

function slotMark(live: LiveView): { label: string; color: string } {
  const change = live.ams.filamentChange;
  if (change) {
    return {
      label: `${change.from.label} → ${change.to.label}`,
      color: change.from.color ?? "var(--cool)",
    };
  }
  const index = live.ams.slots.findIndex((slot) => slot.active);
  if (index >= 0) return { label: `A${index + 1}`, color: live.ams.slots[index]?.color ?? "var(--cool)" };
  if (live.ams.external?.active) return { label: "EXT", color: live.ams.external.color ?? "var(--faint)" };
  return { label: "A-", color: "var(--cool)" };
}

function airTone(airflow: string | null): "cool" | "heat" | "laser" | "" {
  if (airflow === "Cooling") return "cool";
  if (airflow === "Heating") return "heat";
  if (airflow === "Laser") return "laser";
  return "";
}

function speedOn(live: LiveView, mode: { level: number; magnitude: number }): boolean {
  if (live.speed.level !== null) return live.speed.level === mode.level;
  return live.speed.magnitude === mode.magnitude;
}

function num(value: number | null): string {
  if (value === null) return "-";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function lightInk(color: string): boolean {
  if (color.startsWith("var(")) return true;
  return luminance(color) > 160;
}

function luminance(hex: string): number {
  const raw = hex.replace("#", "");
  if (raw.length < 6) return 0;
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  return (r + g + b) / 3;
}
