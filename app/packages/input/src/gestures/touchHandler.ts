import type { NormalizedIntent, Point2D } from '@3da/core';
import type { RawPointerSample } from '../pointer/types';
import type { InputProfile } from '../profiles/profiles';
import {
  clampNumber,
  distanceBetween,
  makeDragCancelIntent,
  midpointOf,
  type ActiveSinglePointer,
  type LastTapRecord,
  type TouchContact,
  type TwoFingerState,
} from './helpers';

export type NormalizerState = {
  readonly hasActiveTool: () => boolean;
  readonly isViewLocked: () => boolean;
  readonly isCameraLocked: () => boolean;
  readonly canDragSelectionAt: (position: Point2D) => boolean;
  readonly profiles: Readonly<Record<'mouse' | 'touch' | 'pen', InputProfile>>;
  readonly palmCooldownMs: number;
  activePointer: ActiveSinglePointer | null;
  readonly touchContacts: Map<number, TouchContact>;
  readonly rejectedTouchIds: Set<number>;
  twoFinger: TwoFingerState | null;
  threeFingerCenter: Point2D | null;
  suppressTouchUntilAllUp: boolean;
  penDown: boolean;
  penHovering: boolean;
  lastPenActivityMs: number;
  lastTap: LastTapRecord | null;
};

export function isPenActiveOrRecent(rt: NormalizerState, timestampMs: number): boolean {
  if (rt.penDown || rt.penHovering) {
    return true;
  }
  return timestampMs - rt.lastPenActivityMs <= rt.palmCooldownMs;
}

export function cancelActiveTouchForPen(
  rt: NormalizerState,
  timestampMs: number,
  intents: NormalizedIntent[],
): void {
  if (rt.activePointer?.device === 'touch') {
    const active = rt.activePointer;
    rt.activePointer = null;
    rt.rejectedTouchIds.add(active.pointerId);
    if (active.dragging && active.role === 'tool') {
      intents.push(
        makeDragCancelIntent(
          active.last,
          active.start,
          { shift: false, ctrl: false, alt: false, meta: false },
          timestampMs,
        ),
      );
    }
  }
  for (const id of rt.touchContacts.keys()) {
    rt.rejectedTouchIds.add(id);
  }
  rt.touchContacts.clear();
  rt.twoFinger = null;
  rt.suppressTouchUntilAllUp = false;
}

export function updatePenState(
  rt: NormalizerState,
  sample: RawPointerSample,
  intents: NormalizedIntent[],
): boolean {
  rt.lastPenActivityMs = sample.timestampMs;
  if (sample.phase === 'down') {
    if (sample.button > 0) {
      return false;
    }
    rt.penDown = true;
    rt.penHovering = false;
    cancelActiveTouchForPen(rt, sample.timestampMs, intents);
    return true;
  }
  if (sample.phase === 'move') {
    if (sample.buttons === 0 && !rt.penDown) {
      rt.penHovering = true;
    }
    return true;
  }
  if (sample.phase === 'up' || sample.phase === 'cancel') {
    rt.penDown = false;
    return true;
  }
  rt.penDown = false;
  rt.penHovering = false;
  return true;
}

function centroidOf(contacts: readonly TouchContact[]): Point2D {
  let x = 0;
  let y = 0;
  for (const c of contacts) {
    x += c.position.x;
    y += c.position.y;
  }
  const n = Math.max(1, contacts.length);
  return { x: x / n, y: y / n };
}

function handleTwoFingerMove(
  rt: NormalizerState,
  sample: RawPointerSample,
  profile: InputProfile,
): readonly NormalizedIntent[] {
  const contacts = Array.from(rt.touchContacts.values());
  const first = contacts[0];
  const second = contacts[1];
  const twoFinger = rt.twoFinger;
  if (!first || !second || !twoFinger) {
    return [];
  }
  const center = midpointOf(first.position, second.position);
  const distance = Math.max(1, distanceBetween(first.position, second.position));
  const dx = center.x - twoFinger.lastCenter.x;
  const dy = center.y - twoFinger.lastCenter.y;
  const intents: NormalizedIntent[] = [];

  if (dx !== 0 || dy !== 0) {
    intents.push({
      channel: 'view',
      event:
        profile.twoFingerDragAction === 'orbit' && !rt.isViewLocked() && !rt.isCameraLocked()
          ? {
              kind: 'orbit',
              delta: { x: dx, y: dy },
              position: center,
              modifiers: sample.modifiers,
              timestampMs: sample.timestampMs,
            }
          : {
              kind: 'pan',
              delta: { x: dx, y: dy },
              center,
              modifiers: sample.modifiers,
              timestampMs: sample.timestampMs,
            },
    });
  }
  if (Math.abs(distance - twoFinger.lastDistance) > 0.5) {
    intents.push({
      channel: 'view',
      event: {
        kind: 'zoom',
        scaleFactor: clampNumber(distance / twoFinger.lastDistance, 0.25, 4),
        center,
        modifiers: sample.modifiers,
        timestampMs: sample.timestampMs,
      },
    });
    twoFinger.lastDistance = distance;
  }
  twoFinger.lastCenter = center;
  return intents;
}

function handleThreeFingerMove(
  rt: NormalizerState,
  sample: RawPointerSample,
): readonly NormalizedIntent[] {
  const contacts = Array.from(rt.touchContacts.values());
  if (contacts.length < 3 || !rt.threeFingerCenter) return [];
  const center = centroidOf(contacts);
  const dx = center.x - rt.threeFingerCenter.x;
  const dy = center.y - rt.threeFingerCenter.y;
  rt.threeFingerCenter = center;
  if (dx === 0 && dy === 0) return [];
  return [
    {
      channel: 'view',
      event: {
        kind: 'pan',
        delta: { x: dx, y: dy },
        center,
        modifiers: sample.modifiers,
        timestampMs: sample.timestampMs,
      },
    },
  ];
}

function handleTouchDown(
  rt: NormalizerState,
  sample: RawPointerSample,
  profile: InputProfile,
): { readonly handled: boolean; readonly intents: readonly NormalizedIntent[] } {
  rt.touchContacts.set(sample.pointerId, {
    pointerId: sample.pointerId,
    position: sample.position,
  });
  if (rt.touchContacts.size < 2) {
    return { handled: false, intents: [] };
  }
  const intents: NormalizedIntent[] = [];
  if (rt.activePointer?.device === 'touch') {
    const active = rt.activePointer;
    rt.activePointer = null;
    if (active.dragging && active.role === 'tool') {
      intents.push(
        makeDragCancelIntent(active.last, active.start, sample.modifiers, sample.timestampMs),
      );
    }
  }
  if (rt.touchContacts.size === 3 && profile.threeFingerPan) {
    rt.twoFinger = null;
    rt.threeFingerCenter = centroidOf(Array.from(rt.touchContacts.values()));
    return { handled: true, intents };
  }
  if (rt.touchContacts.size === 2 && profile.twoFingerPanZoom) {
    const contacts = Array.from(rt.touchContacts.values());
    const a = contacts[0];
    const b = contacts[1];
    if (a && b) {
      rt.twoFinger = {
        lastCenter: midpointOf(a.position, b.position),
        lastDistance: Math.max(1, distanceBetween(a.position, b.position)),
      };
    }
  }
  return { handled: true, intents };
}

export function handleTouchMultitouch(
  rt: NormalizerState,
  sample: RawPointerSample,
  profile: InputProfile,
): { readonly handled: boolean; readonly intents: readonly NormalizedIntent[] } {
  if (rt.rejectedTouchIds.has(sample.pointerId)) {
    if (sample.phase === 'up' || sample.phase === 'cancel' || sample.phase === 'leave') {
      rt.rejectedTouchIds.delete(sample.pointerId);
    }
    return { handled: true, intents: [] };
  }
  if (isPenActiveOrRecent(rt, sample.timestampMs)) {
    if (sample.phase === 'down' || sample.phase === 'move') {
      rt.rejectedTouchIds.add(sample.pointerId);
    }
    return { handled: true, intents: [] };
  }
  if (rt.suppressTouchUntilAllUp) {
    if (sample.phase === 'up' || sample.phase === 'cancel' || sample.phase === 'leave') {
      rt.touchContacts.delete(sample.pointerId);
      if (rt.touchContacts.size === 0) {
        rt.suppressTouchUntilAllUp = false;
      }
    }
    return { handled: true, intents: [] };
  }
  if (sample.phase === 'down') {
    return handleTouchDown(rt, sample, profile);
  }
  if (sample.phase === 'move') {
    const existing = rt.touchContacts.get(sample.pointerId);
    if (existing) {
      existing.position = sample.position;
    }
    if (rt.threeFingerCenter !== null && profile.threeFingerPan) {
      return { handled: true, intents: handleThreeFingerMove(rt, sample) };
    }
    return rt.twoFinger !== null
      ? { handled: true, intents: handleTwoFingerMove(rt, sample, profile) }
      : { handled: false, intents: [] };
  }
  rt.touchContacts.delete(sample.pointerId);
  if (rt.threeFingerCenter !== null) {
    rt.threeFingerCenter = null;
    if (rt.touchContacts.size > 0) rt.suppressTouchUntilAllUp = true;
    return { handled: true, intents: [] };
  }
  if (rt.twoFinger !== null) {
    rt.twoFinger = null;
    if (rt.touchContacts.size > 0) {
      rt.suppressTouchUntilAllUp = true;
    }
    return { handled: true, intents: [] };
  }
  return { handled: false, intents: [] };
}
