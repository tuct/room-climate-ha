"""The rooms' weekly schedules in Home Assistant: stored, timed and applied.

The rules are in schedules_logic.py. A schedule applies a slot once, at its
start, by changing the room's settings as the room page does; the room then
sets its devices. Devices changed by hand are taken back at once: a new slot
ends their leave-alone time. A slot with the same settings as the one before
(midnight included) sends nothing.

A change on a group's room settings that the schedule did not make (the room
page, a card, a room entity, an automation) overrides that group: the schedule
leaves it alone until the next slot with other settings for it, or for the
schedule's minutes. Resume ends that; a pause stops the whole schedule for a
while. Each room keeps one timer, for the next slot start, the end of a
pause or of an override.

A slot's rules follow the room's windows and presence: when they change
during a slot with rules, each group's setting as the room is now (its
first matching rule's, or the slot's) is applied, as at a slot start. A
group overridden by a change on the room stays as it is: the window and
presence do not end an override. "The next slot with other settings" means
another slot plan (its settings and rules), whatever the room is.

What was applied last is stored with the schedule, so a restart applies
nothing that was applied before: a change by hand made before it stays.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import datetime, timedelta
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .rooms_logic import ERR_INVALID, RoomError
from .schedules_logic import (
    GROUPS,
    MANUAL,
    OFF,
    OVERRIDE_MINUTES,
    Schedule,
    Sensors,
    Settings,
    Slot,
    changed_groups,
    copy_day,
    day_of,
    edges_after,
    next_change,
    next_plan_change,
    parse_schedule,
    room_changes,
    slot_at,
    wall_time,
)

if TYPE_CHECKING:
    from .rooms import RoomManager

_LOGGER = logging.getLogger(__name__)

EVENT_SLOT_STARTED = f"{DOMAIN}_slot_started"

STATE_OFF = "off"
STATE_FOLLOWING = "following"
STATE_OVERRIDDEN = "overridden"
STATE_PAUSED = "paused"


def _local_iso(timestamp: float | None) -> str | None:
    """A time as local ISO text (its characters 11-16 are the time of day, HH:MM)."""
    if timestamp is None:
        return None
    return dt_util.as_local(dt_util.utc_from_timestamp(timestamp)).isoformat()


def instant(wall: datetime) -> datetime:
    """A wall-clock time (no time zone) in Home Assistant's time zone, as UTC.

    A time the clocks skip (spring forward) is when they jump past it: a
    02:30 slot starts at 03:00. A time they pass twice (fall back) is the
    first one.
    """
    aware = wall.replace(tzinfo=dt_util.get_default_time_zone())
    utc = dt_util.as_utc(aware)
    if dt_util.as_local(utc).replace(tzinfo=None) == wall:
        return utc
    low, high = sorted((dt_util.as_utc(aware.replace(fold=1)), utc))
    while high - low > timedelta(seconds=1):
        middle = low + (high - low) / 2
        if dt_util.as_local(middle).replace(tzinfo=None) >= wall:
            high = middle
        else:
            low = middle
    return high


def settings_code(settings: Settings | None) -> str | None:
    """A group's setting as one word for wall screens: off, manual_2, quiet, auto_45."""
    if settings is None:
        return None
    mode = settings["mode"]
    if mode in (OFF, MANUAL):
        return mode if mode == OFF else f"{MANUAL}_{settings['level']}"
    return settings.get("profile") or f"auto_{settings['target']}"


@dataclass
class ScheduleState:
    """A schedule's runtime: its pause, its overridden groups, what it applied last."""

    paused: bool = False
    paused_until: float | None = None  # None while paused: until resumed
    # group -> until when (None: until the next slot with other settings for it)
    overrides: dict[str, float | None] = field(default_factory=dict)
    applied: dict[str, dict[str, Any]] = field(default_factory=dict)  # group -> its setting
    # group -> the slot's plan for it (Slot.plan) when it was changed on the room:
    # a change until the next slot holds while the slots plan the same
    held: dict[str, dict[str, Any]] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        """As stored."""
        return {
            "paused": self.paused,
            "paused_until": self.paused_until,
            "overrides": dict(self.overrides),
            "applied": dict(self.applied),
            "held": dict(self.held),
        }

    @classmethod
    def from_dict(cls, data: Any) -> ScheduleState:
        """As stored; anything odd is dropped."""
        if not isinstance(data, dict):
            return cls()

        def stamp(value: Any) -> float | None:
            return float(value) if isinstance(value, (int, float)) else None

        overrides = data.get("overrides") if isinstance(data.get("overrides"), dict) else {}
        applied = data.get("applied") if isinstance(data.get("applied"), dict) else {}
        held = data.get("held") if isinstance(data.get("held"), dict) else {}
        return cls(
            paused=data.get("paused") is True,
            paused_until=stamp(data.get("paused_until")),
            overrides={g: stamp(v) for g, v in overrides.items() if g in GROUPS},
            applied={g: dict(v) for g, v in applied.items() if g in GROUPS and isinstance(v, dict)},
            held={g: dict(v) for g, v in held.items() if g in GROUPS and isinstance(v, dict)},
        )


class Schedules:
    """Every room's schedule, run by the room manager."""

    def __init__(self, manager: RoomManager) -> None:
        """Initialize."""
        self.manager = manager
        self.hass: HomeAssistant = manager.hass
        self.schedules: dict[str, Schedule] = {}
        self.states: dict[str, ScheduleState] = {}
        self._timers: dict[str, CALLBACK_TYPE] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._seen: dict[str, Sensors] = {}  # the windows and presence each room ran on last
        self._started = False

    # ---- storage ----

    def load(self, data: Any) -> None:
        """The stored schedules (rooms' ids -> schedule and state)."""
        if not isinstance(data, dict):
            return
        for room_id, stored in data.items():
            if not isinstance(stored, dict):
                continue
            try:
                self.schedules[room_id] = parse_schedule(stored.get("schedule") or {})
            except RoomError as err:
                _LOGGER.warning("Skipping the stored schedule of room %s: %s", room_id, err)
                continue
            self.states[room_id] = ScheduleState.from_dict(stored.get("state"))

    def dump(self) -> dict[str, Any]:
        """What is stored."""
        return {
            room_id: {
                "schedule": schedule.as_dict(),
                "state": self.states.get(room_id, ScheduleState()).as_dict(),
            }
            for room_id, schedule in self.schedules.items()
            if room_id in self.manager.rooms
        }

    # ---- running ----

    @callback
    def start(self) -> None:
        """Run the schedules: the current slot where it is not applied yet."""
        self._started = True
        for room_id in list(self.schedules):
            self._run_soon(room_id)

    @callback
    def stop(self) -> None:
        """Stop the timers (unload, shutdown)."""
        self._started = False
        for unsub in self._timers.values():
            unsub()
        self._timers.clear()

    @callback
    def _run_soon(self, room_id: str) -> None:
        if self._started:
            self.manager.entry.async_create_background_task(
                self.hass, self._async_run(room_id), f"{DOMAIN} schedule {room_id}"
            )

    async def _async_run(self, room_id: str, force: Iterable[str] = ()) -> None:
        async with self._lock(room_id):
            await self._async_reconcile(room_id, set(force))
        await self.manager.async_save_schedules(room_id)

    def _lock(self, room_id: str) -> asyncio.Lock:
        return self._locks.setdefault(room_id, asyncio.Lock())

    def get(self, room_id: str) -> Schedule:
        """A room's schedule (the default, off, until one is saved)."""
        return self.schedules.get(room_id) or Schedule()

    def _room(self, room_id: str) -> None:
        if room_id not in self.manager.rooms:
            raise RoomError("not_found", "Unknown room")

    def _sensors(self, room_id: str) -> Sensors:
        """The room's windows and presence now, for its slot's rules."""
        return self.manager.schedule_sensors(room_id)

    async def _async_reconcile(self, room_id: str, force: set[str]) -> None:
        """Apply what is due now, then wait for the next time something is."""
        schedule = self.schedules.get(room_id)
        if not self._started or schedule is None or not schedule.enabled:
            self._cancel(room_id)
            return
        if room_id not in self.manager.rooms:
            return
        state = self.states.setdefault(room_id, ScheduleState())
        now = dt_util.utcnow()
        stamp = now.timestamp()
        if state.paused:
            if state.paused_until is None or stamp < state.paused_until:
                self._arm(room_id, now)
                return
            state.paused, state.paused_until = False, None
            state.overrides.clear()
            force = set(GROUPS)
        local = dt_util.as_local(now)
        slot = slot_at(schedule, local)
        sensors = self._seen[room_id] = self._sensors(room_id)
        due: dict[str, dict[str, Any]] = {}
        for group in GROUPS:
            want = dict(slot.effective(group, sensors))
            if group in force:
                state.overrides.pop(group, None)
            elif group in state.overrides:
                until = state.overrides[group]
                if until is None and (
                    slot.plan(group) == state.held[group]
                    if group in state.held
                    else want == state.applied.get(group)
                ):
                    # the same slot plan goes on, whatever the window or presence
                    # does: so does the change on the room
                    continue
                if until is not None and stamp < until:
                    continue
                del state.overrides[group]
                force.add(group)
            if group in force or want != state.applied.get(group):
                due[group] = want
        for group in [g for g in state.held if g not in state.overrides]:
            del state.held[group]
        if due:
            await self._async_apply(room_id, slot, local, due, sensors)
        self._arm(room_id, now)

    async def _async_apply(
        self,
        room_id: str,
        slot: Slot,
        local: datetime,
        due: dict[str, dict[str, Any]],
        sensors: Sensors,
    ) -> None:
        """Put a slot's settings for some groups on the room; their devices are taken back."""
        state = self.states[room_id]
        changes: dict[str, Any] = {}
        for group, settings in due.items():
            changes.update(room_changes(group, settings))
        try:
            await self.manager.async_apply_schedule(room_id, changes, list(due))
        except RoomError as err:
            _LOGGER.warning("Room %s: its schedule could not be applied: %s", room_id, err)
            return
        state.applied.update(due)
        _LOGGER.debug("Room %s: schedule applies %s", room_id, due)
        self.hass.bus.async_fire(
            EVENT_SLOT_STARTED,
            {
                "room": room_id,
                "day": day_of(local.date()),
                "slot_id": slot.id,
                # each group's rule (1, 2, ...), or None for the slot's own setting
                "rules": {group: _rule_number(slot, group, sensors) for group in due},
                "actions": due,
            },
        )

    @callback
    def _cancel(self, room_id: str) -> None:
        if (unsub := self._timers.pop(room_id, None)) is not None:
            unsub()

    @callback
    def _arm(self, room_id: str, now: datetime) -> None:
        """One timer: the next slot start, or the end of the pause or an override."""
        self._cancel(room_id)
        schedule, state = self.schedules[room_id], self.states[room_id]
        times = [
            stamp for stamp in (state.paused_until, *state.overrides.values()) if stamp is not None
        ]
        local = dt_util.as_local(now)
        for day, slot in edges_after(schedule, local):
            times.append(instant(wall_time(day, slot.start)).timestamp())
            break
        if not times:
            return

        @callback
        def _fire(_now: datetime) -> None:
            self._timers.pop(room_id, None)
            self._run_soon(room_id)
            self.manager.async_notify(room_id)

        self._timers[room_id] = async_track_point_in_utc_time(
            self.hass, _fire, dt_util.utc_from_timestamp(max(min(times), now.timestamp()))
        )

    # ---- changes ----

    async def async_set(self, room_id: str, data: Any) -> Schedule:
        """Save a room's schedule; turned on, its current slot is applied at once.

        An edit applies the current slot where its settings changed (for a
        group not overridden). Without `enabled` it stays on or off as it
        is: the panel's edits never undo its switch.
        """
        self._room(room_id)
        if isinstance(data, Mapping) and "enabled" not in data:
            data = {**data, "enabled": self.get(room_id).enabled}
        schedule = parse_schedule(data)
        async with self._lock(room_id):
            old = self.get(room_id)
            self.schedules[room_id] = schedule
            force: set[str] = set()
            if schedule.enabled and not old.enabled:
                self.states[room_id] = ScheduleState()
                force = set(GROUPS)
            elif not schedule.enabled:
                self.states[room_id] = ScheduleState()
            await self._async_reconcile(room_id, force)
        await self.manager.async_save_schedules(room_id)
        return schedule

    async def async_set_enabled(self, room_id: str, enabled: bool) -> None:
        """Turn a room's schedule on or off (its switch)."""
        await self.async_set(room_id, {**self.get(room_id).as_dict(), "enabled": enabled})

    async def async_copy_day(self, room_id: str, source: str, targets: list[str]) -> Schedule:
        """Copy one day's slots to other days."""
        self._room(room_id)
        return await self.async_set(room_id, copy_day(self.get(room_id), source, targets).as_dict())

    async def async_pause(
        self, room_id: str, *, minutes: int | None = None, until_next_slot: bool = False
    ) -> None:
        """Pause a room's schedule: for some minutes, until the next slot, or until resumed."""
        self._room(room_id)
        schedule = self.get(room_id)
        if not schedule.enabled:
            raise RoomError(ERR_INVALID, "The room's schedule is off")
        now = dt_util.utcnow()
        until: float | None = None
        if minutes is not None:
            until = now.timestamp() + minutes * 60
        elif until_next_slot and (
            change := next_change(schedule, dt_util.as_local(now), sensors=self._sensors(room_id))
        ):
            day, slot = change
            until = instant(wall_time(day, slot.start)).timestamp()
        async with self._lock(room_id):
            state = self.states.setdefault(room_id, ScheduleState())
            state.paused, state.paused_until = True, until
            await self._async_reconcile(room_id, set())
        await self.manager.async_save_schedules(room_id)

    async def async_resume(
        self, room_id: str, *, group: str | None = None, devices: bool = False
    ) -> None:
        """Back to the schedule: the current slot, now, for one group or both.

        Ends a pause (always both groups) and the groups' overrides. With
        `devices`, devices changed by hand are taken back too; that works
        without a schedule as well.
        """
        self._room(room_id)
        if group is not None and group not in GROUPS:
            raise RoomError(ERR_INVALID, "group must be purifiers or humidifiers")
        groups = [group] if group else list(GROUPS)
        if devices:
            self.manager.take_back(room_id, groups)
        if not self.get(room_id).enabled:
            return
        async with self._lock(room_id):
            state = self.states.setdefault(room_id, ScheduleState())
            if state.paused:
                state.paused, state.paused_until = False, None
                groups = list(GROUPS)
            for name in groups:
                state.overrides.pop(name, None)
            await self._async_reconcile(room_id, set(groups))
        await self.manager.async_save_schedules(room_id)

    @callback
    def room_changed(self, room_id: str, old: dict[str, Any], new: dict[str, Any]) -> bool:
        """A change on the room that the schedule did not make: those groups are overridden.

        Returns whether that changed the schedule's state (to be stored).
        """
        schedule = self.schedules.get(room_id)
        state = self.states.get(room_id)
        if schedule is None or not schedule.enabled or state is None or state.paused:
            return False
        if not (groups := changed_groups(old, new)):
            return False
        now = dt_util.utcnow()
        until = (
            now.timestamp() + schedule.override_min * 60
            if schedule.override == OVERRIDE_MINUTES
            else None
        )
        slot = slot_at(schedule, dt_util.as_local(now))
        for group in groups:
            state.overrides[group] = until
            state.held[group] = slot.plan(group)
        _LOGGER.debug("Room %s: %s set by hand, the schedule leaves it alone", room_id, groups)
        if self._started:
            self._arm(room_id, now)
        return True

    @callback
    def sensors_changed(self, room_id: str) -> None:
        """The room may have changed: new windows or presence in a slot with rules run it."""
        schedule = self.schedules.get(room_id)
        if not self._started or schedule is None or not schedule.enabled:
            return
        if room_id not in self.manager.rooms:
            return
        sensors = self._sensors(room_id)
        if sensors == self._seen.get(room_id):
            return
        self._seen[room_id] = sensors
        if slot_at(schedule, dt_util.now()).rules:
            self._run_soon(room_id)

    @callback
    def room_removed(self, room_id: str) -> None:
        """A room was deleted: its schedule goes."""
        self._cancel(room_id)
        self.schedules.pop(room_id, None)
        self.states.pop(room_id, None)
        self._locks.pop(room_id, None)
        self._seen.pop(room_id, None)

    # ---- state ----

    @callback
    def status(self, room_id: str) -> dict[str, Any]:
        """What a room's schedule does now and next, for the panel and its sensor."""
        schedule = self.get(room_id)
        if not schedule.enabled:
            return {"state": STATE_OFF}
        state = self.states.get(room_id) or ScheduleState()
        local = dt_util.now()
        slot = slot_at(schedule, local)
        sensors = self._sensors(room_id)

        def start_of(change: tuple[Any, Slot] | None) -> float | None:
            if change is None:
                return None
            return instant(wall_time(change[0], change[1].start)).timestamp()

        change = next_change(schedule, local, sensors=sensors)
        status: dict[str, Any] = {
            "state": STATE_PAUSED
            if state.paused
            else STATE_OVERRIDDEN
            if state.overrides
            else STATE_FOLLOWING,
            "day": day_of(local.date()),
            "slot_id": slot.id,
            "slot_end": _local_iso(instant(wall_time(local.date(), slot.end)).timestamp()),
            "next_start": _local_iso(start_of(change)),
            "paused_until": _local_iso(state.paused_until) if state.paused else None,
            # the slot's rules, and the room now (each group's rule: below)
            "rules": len(slot.rules),
            "sensors": dict(sensors),
        }
        for group in GROUPS:
            group_change = next_change(schedule, local, group, sensors)
            overridden = group in state.overrides
            until = state.overrides.get(group)
            if overridden and until is None:
                until = start_of(next_plan_change(schedule, local, group))
            status[group] = {
                "setting": dict(slot.effective(group, sensors)),
                "rule": _rule_number(slot, group, sensors),
                "next": dict(group_change[1].effective(group, sensors)) if group_change else None,
                "next_start": _local_iso(start_of(group_change)),
                "overridden": overridden,
                "override_until": _local_iso(until) if overridden else None,
            }
        return status


def _rule_number(slot: Slot, group: str, sensors: Sensors) -> int | None:
    """The rule (1, 2, ...) that sets a group now, or None for the slot's own setting."""
    index = slot.rule_for(group, sensors)
    return None if index is None else index + 1
