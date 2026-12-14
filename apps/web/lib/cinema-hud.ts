export type CinemaKind = "printing" | "paused" | "finished" | "idle" | "private" | "offline";

export type CinemaHudModel = {
  kind: CinemaKind;
  kicker: string;
  title: string;
  meta: string;
  percent: number | null;
  showBar: boolean;
  showDials: boolean;
  showMetrics: boolean;
};

export function printing(state: string): boolean {
  return state === "PREPARE" || state === "RUNNING" || state === "PAUSE";
}

/** A job is finished only after it leaves the active states, and never when it failed. */
function finishedJob(state: string, percent: number | null): boolean {
  if (printing(state) || state === "FAILED") return false;
  return state === "FINISH" || percent === 100;
}

function clampPercent(percent: number | null): number | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  return Math.max(0, Math.min(100, Math.round(percent)));
}

function layerLine(layer: number | null, totalLayers: number | null): string | null {
  if (layer === null) return null;
  return totalLayers !== null ? `Layer ${layer} / ${totalLayers}` : `Layer ${layer}`;
}

function joinMeta(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(" · ");
}

export function cinemaHud(input: {
  state: string;
  filename: string | null;
  percent: number | null;
  layer: number | null;
  totalLayers: number | null;
  stageLabel: string | null;
  remainingLabel: string | null;
  cameraVisible: boolean;
  streamUrl: string | null;
  chamberC: number | null;
}): CinemaHudModel {
  const percent = clampPercent(input.percent);
  const file = input.filename?.trim() || null;
  const stream = input.streamUrl?.trim() || "";
  const stage = input.stageLabel && input.stageLabel !== "-" ? input.stageLabel : null;
  const layer = layerLine(input.layer, input.totalLayers);
  const remaining = input.remainingLabel ? `about ${input.remainingLabel}` : null;
  const chamber = input.chamberC === null ? null : `Chamber ${Math.round(input.chamberC)}°`;
  const paused = input.state === "PAUSE";
  const active = printing(input.state);
  const finished = finishedJob(input.state, percent);

  if (paused || active || finished) {
    const kicker = paused ? "Paused" : finished ? "Finished" : "Printing";
    const kind = stream ? (paused ? "paused" : finished ? "finished" : "printing") : "offline";
    const title = file ?? (finished ? "Print complete" : kicker);
    const meta = finished
      ? joinMeta([layer, stage ?? "Finished"]) || "Print complete"
      : joinMeta([layer, paused ? stage : stage ?? "Printing", remaining]) || kicker;
    return {
      kind,
      kicker,
      title,
      meta,
      percent: finished && percent === null ? 100 : percent,
      showBar: finished || percent !== null,
      showDials: true,
      showMetrics: true,
    };
  }

  if (!stream) {
    return {
      kind: "offline",
      kicker: "Camera",
      title: "Camera offline",
      meta: "Stream not set · scroll for the dashboard",
      percent: null,
      showBar: false,
      showDials: false,
      showMetrics: false,
    };
  }

  if (!input.cameraVisible) {
    return {
      kind: "private",
      kicker: "Idle",
      title: "Printer idle",
      meta: joinMeta([chamber, "Camera hidden until a print starts"]) || "Printer idle",
      percent: null,
      showBar: false,
      showDials: false,
      showMetrics: false,
    };
  }

  return {
    kind: "idle",
    kicker: "Idle",
    title: "Printer idle",
    meta: joinMeta([chamber, "Ready · scroll for the dashboard"]) || "Printer idle",
    percent: null,
    showBar: false,
    showDials: false,
    showMetrics: true,
  };
}
