import { getBlockClosure } from "@/services/blockClosures";
import type { MovementDocument, MovementRouteRef, SequentialMovementDefinition as Sequence } from "@/domain/movement";
import type { TimetableActionDefinition as Action, TimetableEntryDefinition as Entry } from "@/services/automationApi";
import type { PersistedRouteTableEntry as Route } from "@/services/clientRouteGraphCache";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { StationRouteDefinition } from "@/domain/layout/stationRoutes";
import { movementText as mt } from "@/components/movement/movementI18n";
import { compileRows, resolveRoute, SequenceRouteError } from "./sequenceRouteRows";
import { followsCheckpoints } from "./sequentialRouteSelection";
import { previewStationRoute } from "@/services/stationRoutePlanner";
import { currentRouteTable, getFreshClientRouteGraphResult } from "@/services/clientRouteGraphCache";
import { ExtendedRouteButtonElement } from "@/models/editor/elements/ExtendedRouteButtonElement";
import { blockSensorWarnings, turnoutAddressWarnings } from "@/services/layoutIntegrity";
import type { MovementRouteCandidate } from "@/services/movementRouteCatalog";

export function routeBlockNames(layout: LayoutView) {
  const names = new Map(layout.blocks.elements.map(b => [b.id, b.name?.trim()]));
  return (id: number) => names.get(id) || `#${id}`;
}

type Name = (id: number) => string;
const path = (ref: MovementRouteRef) => [ref.fromBlockId, ...ref.viaBlockIds, ref.toBlockId];

// Keep wiring checks separate from structural validation. An unfinished plan
// can be saved, but may not run. Only inspect the selected physical path.
export function routeStartCheck(layout: LayoutView, forStation = false) {
  const blocks = new Map(blockSensorWarnings(layout.getAllElements()).map(w => [w.element.id, w.message]));
  const turnouts = turnoutAddressWarnings(layout.track.elements);
  return (route: Route | Pick<MovementRouteCandidate, "turnoutIds" | "blockPath">, allowWaiting = forStation) => {
    const errors = new Set<string>();
    for (const block of route.blockPath) {
      const closed = !allowWaiting && getBlockClosure(block.id);
      if (closed) errors.add(mt("closureBlocked", { block: closed.name }) + (closed.reason ? " · " + closed.reason : ""));
      const error = blocks.get(block.id);
      if (error) errors.add(error);
    }
    // Missing motor addresses can be absent from turnoutStates.
    const ids = "turnoutIds" in route ? route.turnoutIds :
      route.edgePath.flatMap(edge => edge.turnoutPath.map(p => p.elementId));
    for (const id of ids) {
      const warning = turnouts.get(id);
      if (warning) errors.add(warning.message);
    }
    return errors.size ? mt("routeStartBlocked") + " · " + [...errors].join("\n") : undefined;
  };
}
type StartCheck = ReturnType<typeof routeStartCheck>;

/** Report a wiring fault only when it prevents every valid launch. */
export function stationRouteIssue(layout: LayoutView, route: StationRouteDefinition, table: Route[], check: StartCheck) {
  let blocked: string | undefined;
  const available = previewStationRoute(layout, route, 1, table, candidate => {
    const issue = check(candidate, true);
    blocked ??= issue;
    return issue;
  });
  if (available.length) return undefined;
  return blocked ?? mt("stationShuttleNoReturn");
}

// MovementPlanBuilder.SelectRoute matches ordered checkpoints on legacy pages.
// A stored variant must never silently fall back to another physical path.
export function routeIssue(ref: MovementRouteRef | null | undefined, table: Route[], name: Name, check?: StartCheck) {
  if (!ref) return mt("movementRouteEndpointsMissing");
  const ids = path(ref);
  const matches = table.filter(r => r.fromBlockId === ref.fromBlockId && r.toBlockId === ref.toBlockId &&
    r.locoDirection === ref.direction && (ref.variantId ? r.variantId === ref.variantId : !r.referenceOnly) &&
    followsCheckpoints(r, ids));
  if (matches.length === 1) return check?.(matches[0]!);
  return ids.map(name).join(" → ") + " · " + mt(!table.length ? "routeGraphMissing" :
    matches.length ? "routeAmbiguous" : "routeUnavailable");
}

export function reviewSequence(sequence: Sequence, table: Route[], name: Name, editing = false, check?: StartCheck) {
  const rows = new Map<number, string>();
  let issue: string | undefined;
  if (editing && !sequence.segments.length) return { rows, issue };
  if (!sequence.segments.length || sequence.steps.length < 2)
    return { rows, issue: mt("sequenceChoosePath") };

  const mark = (index: number, ref: MovementRouteRef, reason: string, reverse = false) => {
    const ids = path(ref);
    const label = mt("routeNumber", { number: index + 1 });
    rows.set(index, label + " · " + (reverse ? ids.reverse() : ids).map(name).join(" → ") + " · " + reason);
  };
  let start = 0;
  sequence.segments.forEach(({ routeRef: ref, endStepIndex: end }, index) => {
    const origin = sequence.steps[start], destination = sequence.steps[end];
    const route = resolveRoute(table, ref);
    if (!route || end <= start || origin?.blockId !== ref.fromBlockId ||
        destination?.blockId !== ref.toBlockId || origin.direction !== ref.direction ||
        !followsCheckpoints(route, sequence.steps.slice(start, end + 1).map(s => s.blockId))) {
      mark(index, ref, mt(table.length ? "sequenceBroken" : "routeGraphMissing"));
    } else if (!editing && sequence.steps.slice(start + 1, end).some(step => step.waitMode !== "pass")) {
      mark(index, ref, mt("sequenceBroken"));
    } else if (!editing && check) {
      const failure = check(route);
      if (failure) mark(index, ref, failure);
    }
    start = end;
  });
  if (!rows.size) {
    try {
      compileRows(sequence, table, name);
      if (!editing && sequence.directionMode !== "departure") issue = mt("sequenceResave");
      if (sequence.repeat && !sequence.shuttle && sequence.steps[0]?.blockId !== sequence.steps.at(-1)?.blockId)
        issue = mt("sequenceRepeatOpen");
    } catch (error) {
      issue = error instanceof Error ? error.message : String(error);
      if (error instanceof SequenceRouteError) {
        const index = sequence.segments.findIndex(segment => segment.endStepIndex === error.endStepIndex);
        const segment = sequence.segments[index];
        if (segment) mark(index, segment.routeRef, issue, error.returning);
      }
    }
  }
  return { rows, issue: rows.size ? [...rows.values()].join("\n") : issue };
}

export function timetableRouteIssues(entries: Entry[], doc: Pick<MovementDocument, "pages" | "sequences">,
  table: Route[], name: Name, check?: StartCheck) {
  const issues = new Map<Action, string>();
  const sequences = new Map(doc.sequences.map(s => [s.id, s]));
  const pages = new Map(doc.pages.map(p => [p.id, p]));
  for (const entry of entries) for (const action of entry.actions) {
    let issue: string | undefined;
    if (action.targetType === "fromto") issue = routeIssue(action.routeRef, table, name, check);
    if (action.targetType === "movement") {
      const page = pages.get(action.targetId);
      issue = page ? routeIssue(page.routeRef, table, name, check) : mt("timetableMissingMovement");
      if (issue && page) issue = page.name + " · " + issue;
    }
    if (action.targetType === "sequential") {
      const sequence = sequences.get(action.targetId);
      issue = sequence ? reviewSequence(sequence, table, name, false, check).issue : mt("missingSequence");
      if (issue && sequence) issue = sequence.name + " · " + issue;
    }
    if (issue) issues.set(action, issue);
  }
  return issues;
}

export function savedRouteErrors(layout: LayoutView, movement: MovementDocument, timetable: Entry[]) {
  const buttons = layout.buttons.elements.filter((b): b is ExtendedRouteButtonElement =>
    b instanceof ExtendedRouteButtonElement && !!b.fromBlockId && !!b.toBlockId && b.fromBlockId !== b.toBlockId);
  if (!buttons.length && !movement.pages.length && !movement.sequences.length && !layout.stationRoutes?.length &&
      !timetable.some(entry => entry.actions.some(action => action.targetType !== "script"))) return [];
  const failures: string[] = [];
  const table = currentRouteTable(layout);
  const name = routeBlockNames(layout);
  // Temporary closures are not defects in a saved layout.
  const check = routeStartCheck(layout, true);
  if (buttons.length) {
    const graph = getFreshClientRouteGraphResult(layout)?.graph;
    for (const button of buttons) {
      if (!graph?.findRouteBetweenBlocks(button.fromBlockId, button.toBlockId))
        failures.push(button.label + " · " + name(button.fromBlockId) + " → " + name(button.toBlockId) +
          " · " + mt("routeUnavailable"));
    }
  }
  for (const page of movement.pages) {
    if (page.id.startsWith("quick-route-loco-")) continue;
    const issue = routeIssue(page.routeRef, table, name, check);
    if (issue) failures.push(page.name + " · " + issue);
  }
  for (const sequence of movement.sequences) {
    const { issue } = reviewSequence(sequence, table, name, false, check);
    if (issue) failures.push(sequence.name + " · " + issue);
  }
  for (const station of layout.stationRoutes ?? []) {
    const issue = stationRouteIssue(layout, station, table, check);
    if (issue) failures.push(station.name + " · " + issue);
  }
  const issues = timetableRouteIssues(timetable, movement, table, name, check);
  for (const entry of timetable) entry.actions.forEach((action, index) => {
    const issue = issues.get(action);
    if (issue) failures.push(entry.cron + " · #" + (index + 1) + " · " + issue);
  });
  return failures;
}
