"""Rooms: levels, profiles, purifier steps, combining, hold, rising fast and the AQI (no HA)."""

from __future__ import annotations

from dataclasses import replace

import pytest

from custom_components.room_climate.rooms_logic import (
    AQ_FAST,
    AQ_MANUAL,
    AQ_NORMAL,
    AQ_QUIET,
    AQI,
    AQI_FROM_CALCULATED,
    AQI_FROM_INDEX,
    CO2,
    CO2_WINDOW_DROP,
    CO2_WINDOW_FALL,
    CO2_WINDOW_RISE,
    COMBINE_AVG,
    COMBINE_MAX,
    COMBINE_MEDIAN,
    COMBINE_MIN,
    DEFAULT_THRESHOLDS,
    DETECTED,
    DETECTED_CO2,
    ERR_AREA,
    ERR_INVALID,
    ERR_THRESHOLDS,
    HUMIDITY,
    LEVELS_AQI,
    PM1,
    PM10,
    PM25,
    PRESENCE,
    SOURCE_AUTO,
    SOURCE_MANUAL,
    STEP_OFF,
    STEP_SLEEP,
    TEMPERATURE,
    VOC,
    WINDOW,
    Contact,
    DetectedWindow,
    History,
    HumidityKeeper,
    LevelKeeper,
    MemberSpeeds,
    PresenceKeeper,
    PresenceState,
    Reading,
    RoomError,
    RoomSensor,
    SensorWindows,
    Smoother,
    Thermo,
    TrendTracker,
    WindowDetect,
    WindowDetector,
    WindowState,
    air_level,
    air_quality,
    aqi_category,
    aqi_index,
    evaluate,
    hum_level,
    member_ladder,
    member_step,
    merge_sensors,
    parse_config,
    purifier_step,
    room_aqi,
    room_heating,
    room_speed,
    speed_count,
    type_level,
    type_values,
    voc_by_name,
    window_state,
    with_detected,
)

MEMBERS = ["fan.bedroom", "fan.living_room"]
MIN = 60


def _config(**changes):
    return parse_config({"id": "g1", "area_id": "living_room", "purifiers": MEMBERS, **changes})


def _steps(speeds: int, sleep: bool, lowest=1, highest=None, mode=AQ_FAST) -> list:
    rng = MemberSpeeds(lowest, highest)
    return [purifier_step(level, speeds, sleep, rng, mode) for level in (1, 2, 3, 4)]


@pytest.mark.parametrize(
    ("speeds", "quiet", "normal", "fast"),
    [
        # Core200S, Core300S (Sleep and 3 speeds)
        (3, [1, 1, 1, 1], [1, 2, 2, 2], [1, 2, 3, 3]),
        # Core400S, Core600S, Vital (Sleep and 4); Everest Air, Eleva: 4 is Turbo
        (4, [1, 2, 2, 2], [1, 2, 3, 3], [1, 2, 3, 4]),
        # 6 speeds: spread
        (6, [1, 2, 3, 4], [1, 3, 4, 5], [1, 3, 5, 6]),
        # too few speeds to step down: never below Sleep
        (2, [STEP_SLEEP] * 4, [1, 1, 1, 1], [1, 2, 2, 2]),
        (1, [STEP_SLEEP] * 4, [STEP_SLEEP] * 4, [1, 1, 1, 1]),
    ],
)
def test_the_profiles_top_speed(speeds: int, quiet: list, normal: list, fast: list) -> None:
    """Fast tops out at the highest speed, Normal one below, Quiet two below, not below Sleep.

    Good air runs the lowest step, unhealthy air the profile's top.
    """
    rng = MemberSpeeds()
    for mode, expected in ((AQ_QUIET, quiet), (AQ_NORMAL, normal), (AQ_FAST, fast)):
        steps = [purifier_step(air_level(q), speeds, True, rng, mode) for q in range(4)]
        assert steps == expected, mode
    assert purifier_step(0, speeds, True, rng, AQ_NORMAL) is None  # level 0: let go
    assert _steps(speeds, True, mode=AQ_MANUAL) == fast  # a speed set on the room's fan


def test_purifier_step_off_and_sleep() -> None:
    """Off or Sleep as the lowest step: level 1 runs there, the rest spread to the top."""
    assert member_ladder(3, True) == [STEP_OFF, STEP_SLEEP, 1, 2, 3]
    assert member_ladder(3, False) == [STEP_OFF, 1, 2, 3]
    assert _steps(4, True, STEP_OFF) == [STEP_OFF, 2, 3, 4]
    assert _steps(4, False, STEP_OFF) == [STEP_OFF, 2, 3, 4]
    assert _steps(4, True, STEP_SLEEP) == [STEP_SLEEP, 2, 3, 4]
    assert _steps(4, True, STEP_SLEEP, mode=AQ_NORMAL) == [STEP_SLEEP, 1, 2, 3]
    assert _steps(3, True, STEP_SLEEP, 1) == [STEP_SLEEP, 1, 1, 1]
    assert _steps(3, True, STEP_OFF, 1) == [STEP_OFF, STEP_SLEEP, 1, 1]
    assert _steps(4, True, STEP_OFF, mode=AQ_QUIET) == [STEP_OFF, STEP_SLEEP, 1, 2]
    assert _steps(4, False, 1, mode=AQ_QUIET) == [1, 2, 2, 2]
    # Quiet's top never below Sleep, and the lowest never above the top
    assert _steps(3, True, STEP_SLEEP, mode=AQ_QUIET) == [STEP_SLEEP, 1, 1, 1]
    assert _steps(2, True, 1, mode=AQ_QUIET) == [STEP_SLEEP] * 4


def test_member_step_over_humidity_levels() -> None:
    """A humidifier's mist spreads the 4 humidity levels, the rest at the highest."""
    rng = MemberSpeeds()

    def mist(level: int, speeds: int) -> object:
        return member_step(level, speeds, False, rng, 4)

    assert [mist(level, 9) for level in (1, 2, 3, 4)] == [1, 4, 7, 9]
    assert [mist(level, 3) for level in (1, 2, 3, 4)] == [1, 2, 3, 3]
    assert mist(0, 3) is None


def test_room_speed() -> None:
    """The room's speed is its level after its mode, as a purifier of four speeds runs it."""
    for mode, speeds in (
        (AQ_FAST, [1, 2, 3, 4]),
        (AQ_NORMAL, [1, 2, 3, 3]),
        (AQ_QUIET, [1, 2, 2, 2]),
        (AQ_MANUAL, [1, 2, 3, 4]),
    ):
        assert [room_speed(level, mode) for level in (1, 2, 3, 4)] == speeds, mode
    assert room_speed(0, AQ_NORMAL) == 0  # the room lets go


def test_purifier_step_narrowed() -> None:
    """Sleep without the preset is speed 1; a range above the fan's speeds is cut."""
    assert _steps(3, False, STEP_SLEEP) == [1, 2, 3, 3]
    assert _steps(3, True, 2, 6) == [2, 3, 3, 3]
    assert _steps(3, True, 4) == [3, 3, 3, 3]
    # the room's highest is Fast's top; Normal one below, down to the lowest
    assert _steps(4, True, 1, 3, AQ_NORMAL) == [1, 2, 2, 2]
    assert _steps(4, True, 3, 3, AQ_NORMAL) == [2, 2, 2, 2]


def test_speed_count() -> None:
    """From the fan's percentage step; 4 when it has none."""
    assert speed_count(25) == 4
    assert speed_count(33.333333333333336) == 3
    assert speed_count(None) == 4
    assert speed_count("x") == 4
    assert speed_count(0) == 4


def test_type_level() -> None:
    """Good (0) below the first threshold; the Levoit AQI level 1-4 is 0-3."""
    config = _config()
    values = (0, 11.9, 12, 35, 54, 55, 124, 125, 783)
    assert [type_level(config, PM25, v) for v in values] == [0, 0, 1, 2, 2, 3, 3, 3, 3]
    assert [type_level(config, PM10, v) for v in (54, 55, 155, 300, 355)] == [0, 1, 2, 3, 3]
    assert [type_level(config, AQI, v) for v in (0, 1, 2, 3, 4, 5)] == [0, 0, 1, 2, 3, 3]


def test_parse_defaults() -> None:
    """Defaults; as_dict round-trips."""
    config = _config()
    assert config.hold_min == 2
    assert config.aq_mode == AQ_NORMAL
    assert config.thresholds == DEFAULT_THRESHOLDS
    # the highest for air quality, the average for the rest
    assert config.combine == {
        PM1: COMBINE_MAX,
        PM25: COMBINE_MAX,
        PM10: COMBINE_MAX,
        AQI: COMBINE_MAX,
        TEMPERATURE: COMBINE_AVG,
        HUMIDITY: COMBINE_AVG,
        "pressure": COMBINE_AVG,
        CO2: COMBINE_AVG,
        VOC: COMBINE_AVG,
    }
    assert config.rise.pm25 == 20
    assert config.member_speeds == {}
    assert parse_config(config.as_dict()) == config


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"area_id": None, "name": " "}, ERR_AREA),
        ({"area_id": 3}, ERR_INVALID),
        ({"aq_mode": "party"}, ERR_INVALID),
        ({"mode": "party"}, ERR_INVALID),
        ({"levels_from": "guess"}, ERR_INVALID),
        ({"thresholds": {PM25: [35, 30, 150]}}, ERR_THRESHOLDS),
        ({"thresholds": {PM25: [12, 35]}}, ERR_INVALID),
        ({"thresholds": {PM25: [12, 35, 55, 125, 200]}}, ERR_INVALID),
        ({"thresholds": {PM25: [12, 55, 35]}}, ERR_THRESHOLDS),
        ({"aq_mode": AQ_MANUAL, "manual_level": 5}, ERR_INVALID),
        ({"hum_manual_level": 0}, ERR_INVALID),
        ({"thresholds": {PM10: [-1, 35, 50]}}, ERR_INVALID),
        ({"sensors": [{"entity_id": "sensor.x", "type": "radon"}]}, ERR_INVALID),
        ({"combine": {PM25: "sum"}}, ERR_INVALID),
        ({"rise": {"pm25": -1}}, ERR_INVALID),
        ({"member_speeds": {"fan.bedroom": {"lowest": 3, "highest": 2}}}, ERR_INVALID),
        ({"member_speeds": {"fan.bedroom": {"lowest": "turbo"}}}, ERR_INVALID),
        ({"member_speeds": {"fan.bedroom": {"highest": 0}}}, ERR_INVALID),
    ],
)
def test_parse_rejects(changes: dict, code: str) -> None:
    """What the editor would refuse to save."""
    with pytest.raises(RoomError) as err:
        _config(**changes)
    assert err.value.code == code


def test_parse_lenient_preview() -> None:
    """The preview takes an unfinished room; one purifier, or none, is a room."""
    config = parse_config({"purifiers": ["fan.bedroom"]}, check=False)
    assert config.purifiers == ("fan.bedroom",)
    assert config.name == ""
    assert config.area_id is None
    assert _config(purifiers=[]).purifiers == ()


def test_parse_member_speeds() -> None:
    """Members only; the default range is not stored."""
    config = _config(
        member_speeds={
            "fan.bedroom": {"lowest": STEP_SLEEP, "highest": 3},
            "fan.living_room": {"lowest": 1, "highest": None},
            "fan.gone": {"lowest": STEP_OFF},
        }
    )
    assert config.member_speeds == {"fan.bedroom": MemberSpeeds(STEP_SLEEP, 3)}
    assert config.speeds_of("fan.living_room") == MemberSpeeds()
    assert parse_config(config.as_dict()) == config


def test_parse_earlier_version() -> None:
    """A group saved by 0.6: AQI index dropped, levels kept, max speeds as highest."""
    config = parse_config(
        {"id": "g1", "name": "Living room", "members": MEMBERS},
        check=False,
    )
    assert config.purifiers == tuple(MEMBERS)
    assert config.aq_mode == AQ_NORMAL  # Auto is Normal
    assert config.area_id is None
    config = parse_config(
        {
            "id": "g1",
            "area_id": "living_room",
            "members": MEMBERS,
            "max_speed": 3,
            "member_max_speed": {"fan.bedroom": 2},
            "thresholds": {
                PM25: [12, 35, 55, 100],
                "aqi": [2, 3, 4, 4],
                "aqi_index": [50, 100, 150, 200],
            },
            "sensors": [
                {"entity_id": "sensor.eleva_aqi", "type": "aqi_index", "source": "auto"},
                {"entity_id": "sensor.hall_pm25", "type": PM25, "source": "manual"},
            ],
            "rise": {"enabled": True, "pm25": 15, "aqi_index": 25, "window_min": 5},
            "manual_level": 3,
            "mode": "manual",
        }
    )
    # the first dropped: moderate, unhealthy for sensitive groups and unhealthy
    assert config.thresholds[PM25] == (35, 55, 100)
    assert [s.entity_id for s in config.sensors] == ["sensor.hall_pm25"]
    assert config.member_speeds == {
        "fan.bedroom": MemberSpeeds(1, 2),
        "fan.living_room": MemberSpeeds(1, 3),
    }
    assert config.rise.pm25 == 15
    assert config.aq_mode == AQ_MANUAL  # hands off now: the level goes
    assert config.manual_level is None
    # all speeds before: nothing to store
    assert _config(max_speed=4).member_speeds == {}


def test_parse_manual_levels() -> None:
    """Manual's level for the purifiers and for the humidifiers: none, or 1 to 4."""
    config = _config(aq_mode=AQ_MANUAL)
    assert (config.manual_level, config.hum_manual_level) == (None, None)
    config = _config(aq_mode=AQ_MANUAL, manual_level=2, hum_manual_level=4)
    assert (config.manual_level, config.hum_manual_level) == (2, 4)
    assert parse_config(config.as_dict()) == config


def test_parse_aq_profile() -> None:
    """Auto's profile is kept in Manual, so Auto goes back to it."""
    assert _config().aq_profile == AQ_NORMAL
    assert _config(aq_mode=AQ_QUIET).aq_profile == AQ_QUIET
    # a profile picked as the mode wins over a stored one
    assert _config(aq_mode=AQ_FAST, aq_profile=AQ_QUIET).aq_profile == AQ_FAST
    config = _config(aq_mode=AQ_MANUAL, aq_profile=AQ_QUIET)
    assert config.aq_profile == AQ_QUIET
    assert parse_config(config.as_dict()) == config
    # a mode changed in place (the fan's preset) is the profile it saves
    assert replace(config, aq_mode=AQ_FAST).as_dict()["aq_profile"] == AQ_FAST
    with pytest.raises(RoomError):
        _config(aq_mode=AQ_MANUAL, aq_profile=AQ_MANUAL)


def test_parse_room_before_hazardous() -> None:
    """A room saved by 0.1.1 has 3 thresholds, as now; 0.2 to 0.4 had hazardous too."""
    config = _config(thresholds={PM25: [10, 30, 50], PM10: [55, 155, 400]})
    assert config.thresholds[PM25] == (10, 30, 50)
    assert config.thresholds[PM10] == (55, 155, 400)
    # hazardous counts as unhealthy: its threshold is dropped
    assert _config(thresholds={PM25: [12, 35, 55, 125]}).thresholds[PM25] == (12, 35, 55)
    assert config.thresholds[PM1] == DEFAULT_THRESHOLDS[PM1]
    assert parse_config(config.as_dict()) == config


def test_merge_sensors() -> None:
    """Members' sensors minus removed ones, then the user's; no duplicates."""
    auto = [
        RoomSensor("sensor.bedroom_pm25", PM25),
        RoomSensor("sensor.bedroom_aqi", AQI),
        RoomSensor("sensor.living_pm25", PM25),
    ]
    chosen = [
        RoomSensor("sensor.old_member_pm25", PM25, SOURCE_AUTO),  # member left
        RoomSensor("sensor.hall_pm25", PM25, SOURCE_MANUAL),
        RoomSensor("sensor.living_pm25", PM25, SOURCE_MANUAL),
    ]
    merged = merge_sensors(auto, chosen, removed=["sensor.bedroom_aqi"])
    assert [(s.entity_id, s.source) for s in merged] == [
        ("sensor.bedroom_pm25", SOURCE_AUTO),
        ("sensor.living_pm25", SOURCE_AUTO),
        ("sensor.hall_pm25", SOURCE_MANUAL),
    ]


def _pm(value: float | None, entity_id: str = "sensor.pm25") -> list[Reading]:
    return [Reading(entity_id, PM25, value)]


def test_level_up_at_once_down_one_per_hold() -> None:
    """Raising never waits; lowering waits hold_min per level, one level at a time."""
    config = _config(rise={"enabled": False}, hold_min=10)
    keeper = LevelKeeper()
    keeper.step(config, _pm(5), 0)
    assert keeper.level == 1  # good air: level 1, not let go
    result = keeper.step(config, _pm(783), 10)
    assert keeper.level == 4
    assert result.worst is not None
    assert result.worst.value == 783
    keeper.step(config, _pm(5), 20)
    assert keeper.level == 4  # holds
    keeper.step(config, _pm(5), 10 + 10 * MIN)
    assert keeper.level == 3  # one step at a time
    keeper.step(config, _pm(5), 10 + 15 * MIN)
    assert keeper.level == 3
    keeper.step(config, _pm(40), 10 + 16 * MIN)
    assert keeper.level == 3  # moderate air, level 3: stays, timer not reset
    keeper.step(config, _pm(5), 10 + 20 * MIN)
    assert keeper.level == 2
    for minutes in (30, 40, 50):
        keeper.step(config, _pm(5), 10 + minutes * MIN)
    assert keeper.level == 1  # never below level 1 while a sensor has a value


def test_now_level_skips_the_hold() -> None:
    """The apply button: the sensors' level at once, down too."""
    config = _config(rise={"enabled": False}, hold_min=10)
    keeper = LevelKeeper()
    keeper.step(config, _pm(783), 0)
    keeper.step(config, _pm(20), 1 * MIN, now_level=True)
    assert keeper.level == 2


def test_worst_type_wins() -> None:
    """Each type's value sets its level; the worst type sets the group's."""
    config = _config(rise={"enabled": False})
    keeper = LevelKeeper()
    result = keeper.step(
        config,
        [
            Reading("sensor.a", PM25, 20),  # good
            Reading("sensor.b", PM10, 200),  # moderate
            Reading("sensor.c", PM1, None),  # skipped
        ],
        0,
    )
    assert keeper.level == 3
    assert result.worst is not None
    assert result.worst.type == PM10
    assert result.worst.top == "sensor.b"
    assert result.levels == {"sensor.a": 1, "sensor.b": 2}
    assert result.usable == 2


@pytest.mark.parametrize(
    ("how", "value", "quality", "level"),
    [
        (COMBINE_MAX, 60, 3, 4),
        (COMBINE_AVG, 30, 1, 2),
        (COMBINE_MEDIAN, 20, 1, 2),
        (COMBINE_MIN, 10, 0, 1),
    ],
)
def test_combine(how: str, value: float, quality: int, level: int) -> None:
    """Several sensors of one type make one value, as the group says."""
    config = _config(rise={"enabled": False}, combine={PM25: how})
    readings = [
        Reading("sensor.a", PM25, 10),
        Reading("sensor.b", PM25, 20),
        Reading("sensor.c", PM25, 60),
        Reading("sensor.d", PM25, None),
    ]
    result = LevelKeeper().step(config, readings, 0)
    assert result.worst is not None
    assert result.worst.value == value
    assert result.worst.level == quality
    assert result.worst.sensors == ("sensor.a", "sensor.b", "sensor.c")
    assert result.worst.top == "sensor.c"
    assert result.target == level
    # each sensor's own level stays as if it were alone
    assert result.levels == {"sensor.a": 0, "sensor.b": 1, "sensor.c": 3}


def test_rising_fast() -> None:
    """A PM2.5 climb of rise.pm25 within the window counts as unhealthy: level 4."""
    config = _config()
    keeper = LevelKeeper()
    keeper.step(config, _pm(8), 0)
    result = keeper.step(config, _pm(20), 2 * MIN)  # +12: level 2 only
    assert keeper.level == 2
    assert result.rising is None
    result = keeper.step(config, _pm(28), 4 * MIN)  # +20 in 4 minutes
    assert keeper.level == 4
    assert result.rising is not None


def test_rising_counts_from_value_before_window() -> None:
    """A sensor that sat still for long: the climb counts from its old value."""
    config = _config()
    keeper = LevelKeeper()
    keeper.step(config, _pm(5), 0)
    keeper.step(config, _pm(5), 60 * MIN)  # same value, no new sample needed
    keeper.step(config, _pm(30), 61 * MIN)
    assert keeper.level == 4


def test_slow_climb_is_not_rising() -> None:
    """The same climb over longer than the window is not rising fast."""
    config = _config()
    keeper = LevelKeeper()
    for minute, value in enumerate(range(5, 30, 2)):
        keeper.step(config, _pm(value), minute * 3 * MIN)
    assert keeper.level == 2  # 29 µg/m³: level 2


def test_no_data_holds_then_lets_go() -> None:
    """Every sensor unavailable: hold the level for hold_min, then level 0."""
    config = _config(rise={"enabled": False}, hold_min=10)
    keeper = LevelKeeper()
    keeper.step(config, _pm(40), 0)
    assert keeper.level == 3
    keeper.step(config, _pm(None), 1 * MIN)
    keeper.step(config, _pm(None), 10 * MIN)
    assert keeper.level == 3
    keeper.step(config, _pm(None), 11 * MIN)
    assert keeper.level == 0


def test_release_then_auto_takes_the_level_at_once() -> None:
    """Manual or off lets go: level 0; back in Auto the sensors' level comes at once."""
    config = _config(rise={"enabled": False})
    keeper = LevelKeeper()
    keeper.step(config, _pm(80), 0)
    assert keeper.level == 4
    keeper.release()
    assert keeper.level == 0
    keeper.step(config, _pm(20), 1)
    assert keeper.level == 2


def test_air_quality() -> None:
    """The worst type on the room's thresholds, 0 good to 3 unhealthy."""
    config = _config(aqi_from=AQI_FROM_INDEX)
    quality = air_quality(
        config,
        [
            Reading("sensor.a", PM25, 40),  # moderate
            Reading("sensor.b", AQI, 4),  # the purifier's poor: bad
            Reading("sensor.c", PM1, None),
        ],
    )
    assert quality.level == 3
    assert quality.worst is not None
    assert quality.worst.top == "sensor.b"
    assert quality.levels == {"sensor.a": 2, "sensor.b": 3}
    assert air_quality(config, [Reading("sensor.a", PM25, 3)]).level == 0
    assert air_quality(config, [Reading("sensor.a", PM25, 200)]).level == 3
    assert air_quality(config, [Reading("sensor.a", PM25, None)]).level is None
    assert air_quality(config, []).level is None


def test_air_level() -> None:
    """Good air is level 1, unhealthy 4; none lets go."""
    assert [air_level(quality) for quality in (None, 0, 1, 2, 3)] == [0, 1, 2, 3, 4]


def test_the_level_is_the_same_in_every_profile() -> None:
    """The air picks the level, the profile only the purifiers' top; rising fast is 4."""
    for mode in (AQ_QUIET, AQ_NORMAL, AQ_FAST):
        result = evaluate(_config(aq_mode=mode), _pm(40), History())
        assert (result.sensor_level, result.target) == (2, 3)  # moderate
    history = History()
    history.add(_pm(5), 0, 300)
    for mode in (AQ_QUIET, AQ_NORMAL, AQ_FAST):
        result = evaluate(_config(aq_mode=mode), _pm(30), history)
        assert result.rising is not None
        assert (result.sensor_level, result.target) == (3, 4)


def test_levels_from_the_aqi() -> None:
    """With levels from the AQI, PM2.5 and PM10 use the AQI categories, PM1 its own."""
    config = _config(levels_from=LEVELS_AQI, thresholds={PM25: [1, 2, 3], PM1: [1, 2, 3]})
    values = (9, 9.1, 35.4, 35.5, 55.4, 55.5, 125.5)
    assert [type_level(config, PM25, v) for v in values] == [0, 1, 1, 2, 2, 3, 3]
    assert [type_level(config, PM10, v) for v in (54, 55, 155, 255, 355)] == [0, 1, 2, 3, 3]
    assert type_level(config, PM1, 2) == 2
    assert parse_config(config.as_dict()) == config


def test_the_room_aqi_source_rates_the_air_on_the_aqi() -> None:
    """Only the room AQI's source rates the air, on the AQI's categories and on thresholds."""
    readings = [
        Reading("sensor.pm25", PM25, 40),  # AQI: unhealthy for sensitive groups, moderate
        Reading("sensor.pm1", PM1, 200),  # own thresholds: unhealthy
        Reading("sensor.index", AQI, 4),  # the purifier's poor: bad
    ]
    calculated = _config(levels_from=LEVELS_AQI)
    assert calculated.aqi_from == AQI_FROM_CALCULATED
    assert air_quality(calculated, readings).level == 2  # PM2.5 alone
    index = _config(levels_from=LEVELS_AQI, aqi_from=AQI_FROM_INDEX)
    assert air_quality(index, readings).level == 3  # the AQI index alone
    assert evaluate(index, readings, History()).target == 4
    assert evaluate(calculated, readings, History()).target == 3
    # without a value of its source, the other one
    assert air_quality(index, readings[:2]).level == 2
    assert air_quality(calculated, readings[2:]).level == 3
    # on the room's thresholds every particle type: PM1 is unhealthy
    assert air_quality(_config(), readings).level == 3
    assert air_quality(_config(aqi_from=AQI_FROM_INDEX), readings[1:2]).level == 3
    assert air_quality(_config(aqi_from=AQI_FROM_INDEX), readings[:1]).level == 2
    assert parse_config(index.as_dict()) == index
    with pytest.raises(RoomError):
        parse_config({**index.as_dict(), "aqi_from": "x"})


def test_other_types_are_shown_only() -> None:
    """Temperature, humidity and the rest have a value and spread, no level."""
    config = _config()
    readings = [
        Reading("sensor.t1", TEMPERATURE, 20),
        Reading("sensor.t2", TEMPERATURE, 23),
        Reading("sensor.t3", TEMPERATURE, None),
        Reading("sensor.h", HUMIDITY, 41),
    ]
    (temperature, humidity) = type_values(config, readings)
    assert temperature.type == TEMPERATURE
    assert (temperature.value, temperature.how) == (21.5, COMBINE_AVG)
    assert (temperature.min, temperature.max, temperature.avg) == (20, 23, 21.5)
    assert temperature.sensors == ("sensor.t1", "sensor.t2")
    assert temperature.level is None
    assert humidity.value == 41
    result = evaluate(config, readings, History())
    assert (result.usable, result.target, result.worst) == (0, 0, None)
    quality = air_quality(config, [*readings, *_pm(40)])
    assert quality.level == 2
    assert quality.levels == {"sensor.pm25": 2}


@pytest.mark.parametrize(
    ("kind", "concentration", "aqi"),
    [
        (PM25, 0, 0),
        (PM25, 9.0, 50),
        (PM25, 9.09, 50),  # cut to 9.0
        (PM25, 9.1, 51),
        (PM25, 17.4, 66),
        (PM25, 35.4, 100),
        (PM25, 55.5, 151),
        (PM25, 325.4, 500),
        (PM25, 900, 500),
        (PM10, 26, 24),
        (PM10, 54.9, 50),  # cut to 54
        (PM10, 155, 101),
        (PM10, 604, 500),
    ],
)
def test_aqi_index(kind: str, concentration: float, aqi: int) -> None:
    """The EPA's bands (PM2.5 as revised in 2024), interpolated."""
    assert aqi_index(kind, concentration) == aqi


def test_room_aqi() -> None:
    """The higher of PM2.5 and PM10; either alone; none without both."""
    aqi = room_aqi(17.4, 26)
    assert aqi is not None
    assert (aqi.value, aqi.category, aqi.main, aqi.pm25, aqi.pm10) == (66, "moderate", PM25, 66, 24)
    aqi = room_aqi(3, 200)
    assert aqi is not None
    assert (aqi.value, aqi.main) == (123, PM10)
    assert room_aqi(None, 40) is not None
    assert room_aqi(None, None) is None
    assert [aqi_category(v) for v in (0, 50, 51, 150, 151, 201, 301, 500)] == [
        "good",
        "good",
        "moderate",
        "unhealthy_sensitive",
        "unhealthy",
        "unhealthy",
        "unhealthy",
        "unhealthy",
    ]


def test_smoother() -> None:
    """Each value counts for as long as it held, over the last 10 minutes."""
    smoother = Smoother()
    assert smoother.mean(0) is None
    smoother.add(0, 10)
    assert smoother.mean(0) == 10
    smoother.add(5 * MIN, 30)
    assert smoother.mean(10 * MIN) == 20  # 5 minutes each
    assert smoother.mean(15 * MIN) == 30  # the 10 only held before the window
    smoother.add(16 * MIN, 30)
    assert smoother.mean(16 * MIN) == 30
    smoother.add(17 * MIN, None)  # no value: starts over
    assert smoother.mean(17 * MIN) is None


def test_hum_level() -> None:
    """Below the target: 1 under 3 %, 2 from 3 %, 3 from 6 %, 4 from 10 %; 0 at it."""
    steps = (3, 6, 10)
    assert [hum_level(d, steps) for d in (-1, 0, 0.5, 2.9, 3, 6, 9.9, 10, 30)] == [
        0,
        0,
        1,
        1,
        2,
        3,
        3,
        4,
        4,
    ]


def test_humidity_keeper() -> None:
    """Starts 2 % below the target, up at once, down per hold, off at the target."""
    config = _config(hum_target=50, hum_hold_min=10)
    keeper = HumidityKeeper()
    assert keeper.step(config, 49, 0).target == 0  # 1 % below: not yet
    assert keeper.level == 0
    keeper.step(config, 48, 1)
    assert keeper.level == 1  # 2 % below: on
    keeper.step(config, 49, 2)
    assert keeper.level == 1  # running: stays on until the target
    keeper.step(config, 39, 3)
    assert keeper.level == 4  # up at once
    keeper.step(config, 49, 4)
    assert keeper.level == 4  # holds
    keeper.step(config, 49, 3 + 10 * MIN)
    assert keeper.level == 3  # one level per hold
    result = keeper.step(config, 50, 3 + 11 * MIN)
    assert (keeper.level, result.deficit) == (0, 0)  # off at the target, at once
    assert not keeper.released


def test_humidity_keeper_without_value() -> None:
    """No humidity value: the level holds for one hold time, then the room lets go."""
    config = _config(hum_target=50, hum_hold_min=2)
    keeper = HumidityKeeper()
    assert keeper.released
    keeper.step(config, 42, 0)
    assert (keeper.level, keeper.released) == (3, False)
    keeper.step(config, None, 1)
    assert (keeper.level, keeper.released) == (3, False)
    keeper.step(config, None, 1 + 2 * MIN)
    assert (keeper.level, keeper.released) == (0, True)


def test_parse_humidity() -> None:
    """Humidity settings: defaults, per-humidifier ranges and warm mist, round trip."""
    config = _config()
    assert (config.humidifiers, config.hum_mode, config.hum_target) == ((), "auto", 50)
    assert config.hum_steps == (3, 6, 10)
    assert config.warm_of("humidifier.x", 1) == 0
    assert config.warm_of("humidifier.x", 4) == 3
    config = _config(
        humidifiers=["humidifier.oasis", "switch.plug"],
        hum_mode="manual",
        hum_target=55,
        hum_steps=[2, 4, 8],
        mist_ranges={"humidifier.oasis": {"lowest": 2, "highest": 6}, "humidifier.gone": {}},
        warm_levels={"humidifier.oasis": [0, 0, 3, 3], "switch.plug": [0, 1, 2, 3]},
    )
    assert config.mist_of("humidifier.oasis") == MemberSpeeds(2, 6)
    assert config.mist_of("switch.plug") == MemberSpeeds()
    assert config.warm_levels == {"humidifier.oasis": (0, 0, 3, 3)}  # the default is not kept
    assert config.warm_of("humidifier.oasis", 3) == 3
    assert parse_config(config.as_dict()) == config


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"hum_target": 80}, ERR_INVALID),
        ({"hum_mode": "fast"}, ERR_INVALID),
        ({"hum_steps": [3, 6]}, ERR_INVALID),
        ({"hum_steps": [6, 3, 10]}, ERR_THRESHOLDS),
        ({"hum_steps": [0, 3, 10]}, ERR_INVALID),
        ({"humidifiers": ["h.x"], "warm_levels": {"h.x": [0, 1, 2]}}, ERR_INVALID),
        ({"humidifiers": ["h.x"], "warm_levels": {"h.x": [0, 1, 2, 4]}}, ERR_INVALID),
        (
            {"humidifiers": ["h.x"], "mist_ranges": {"h.x": {"lowest": 5, "highest": 2}}},
            ERR_INVALID,
        ),
    ],
)
def test_parse_humidity_rejects(changes: dict, code: str) -> None:
    """Humidity settings the editor would refuse."""
    with pytest.raises(RoomError) as err:
        _config(**changes)
    assert err.value.code == code


# ---- windows and presence ----


def test_window_and_presence_sensors_are_saved() -> None:
    """Window and presence sensors are room sensors; they are not combined."""
    config = _config(
        sensors=[
            {"entity_id": "binary_sensor.window", "type": WINDOW},
            {"entity_id": "binary_sensor.motion", "type": PRESENCE},
        ],
        presence_hold_min=5,
    )
    assert [s.type for s in config.sensors] == [WINDOW, PRESENCE]
    assert config.presence_hold_min == 5
    assert WINDOW not in config.combine
    assert parse_config(config.as_dict()) == config
    assert _config().presence_hold_min == 1
    # not a number: no value of its own among the combined types
    assert type_values(config, [Reading("binary_sensor.window", WINDOW, None)]) == []


@pytest.mark.parametrize("hold", [-1, 241, 1.5, True])
def test_presence_hold_rejects(hold: object) -> None:
    """The hold time is 0 to 240 whole minutes."""
    with pytest.raises(RoomError) as err:
        _config(presence_hold_min=hold)
    assert err.value.code == ERR_INVALID


def test_window_state() -> None:
    """Open while any is open, since the first of the open ones opened."""
    assert window_state([]).open is None
    assert window_state([Contact("binary_sensor.a", None)]).open is None
    closed = window_state(
        [Contact("binary_sensor.a", False, 100), Contact("binary_sensor.b", None)]
    )
    assert (closed.open, closed.sensors, closed.since) == (False, (), None)
    opened = window_state(
        [
            Contact("binary_sensor.a", True, 300),
            Contact("binary_sensor.b", False, 50),
            Contact("binary_sensor.c", True, 200),
        ]
    )
    assert opened.open is True
    assert opened.sensors == ("binary_sensor.a", "binary_sensor.c")
    assert opened.since == 200


def test_window_detect_is_saved() -> None:
    """Off by default; from the temperature, the CO2 or both; earlier settings are dropped."""
    assert _config().window_detect == WindowDetect()
    assert not WindowDetect().enabled
    config = _config(window_detect={"temperature": True})
    assert config.window_detect == WindowDetect(temperature=True)
    assert config.window_detect.enabled
    assert parse_config(config.as_dict()) == config
    assert config.as_dict()["window_detect"] == {"enabled": True, "temperature": True, "co2": False}
    co2 = _config(window_detect={"co2": True})
    assert co2.window_detect == WindowDetect(co2=True)
    assert parse_config(co2.as_dict()) == co2
    # before: "enabled" alone, both now
    old = _config(window_detect={"enabled": True, "drop": 1.5, "max_min": 20, "keep_min": 9})
    assert old.window_detect == WindowDetect(temperature=True, co2=True)
    assert _config(window_detect={"enabled": False}).window_detect == WindowDetect()


@pytest.mark.parametrize("detect", ["x", {"enabled": "yes"}, {"co2": "yes"}])
def test_window_detect_rejects(detect: object) -> None:
    with pytest.raises(RoomError) as err:
        _config(window_detect=detect)
    assert err.value.code == ERR_INVALID


def test_window_detector() -> None:
    """Open on a quick fall; closed once the temperature is stable or rises again."""
    w = WindowDetector()
    assert w.state == DetectedWindow(None)
    assert w.step(None, 0).open is None
    assert w.step(21.0, 0) == DetectedWindow(False)
    # a slow fall is no window: 0.5 per 5 minutes
    for i in range(1, 5):
        assert w.step(21.0 - 0.5 * i, i * 5 * MIN).open is False
    # a quick one is: 1.5 within 7 minutes
    now = 20 * MIN
    assert w.step(18.6, now + 1 * MIN).open is False
    state = w.step(18.0, now + 2 * MIN)
    # from 19.5, the value when the window began
    assert state == DetectedWindow(True, now + 2 * MIN, 1.5)
    # open while it keeps falling, however long
    assert w.step(17.2, now + 6 * MIN) == DetectedWindow(True, now + 2 * MIN, 2.3)
    assert w.step(17.1, now + 10 * MIN).open is True
    assert w.step(17.0, now + 14 * MIN).open is True
    # stable: not 0.1 lower for 5 minutes, a little up and down included
    assert w.step(17.1, now + 16 * MIN).open is True
    assert w.step(17.0, now + 18 * MIN).open is True
    assert w.step(17.0, now + 19 * MIN) == DetectedWindow(False)
    # the drop has to happen again
    assert w.step(16.9, now + 20 * MIN).open is False
    assert w.step(15.9, now + 22 * MIN).open is True
    # and it closes once it rises 0.3 from its lowest
    assert w.step(16.1, now + 23 * MIN).open is True
    assert w.step(16.2, now + 24 * MIN) == DetectedWindow(False)
    w.reset()
    assert w.state == DetectedWindow(None)


def test_window_detector_co2() -> None:
    """The same from the CO2: 150 ppm within 5 minutes, in whole ppm."""
    w = WindowDetector(CO2_WINDOW_DROP, CO2_WINDOW_RISE, CO2_WINDOW_FALL, 0)
    assert w.step(1200, 0) == DetectedWindow(False)
    # people breathing it down slowly is no window
    assert w.step(1150, 5 * MIN).open is False
    assert w.step(1100, 10 * MIN).open is False
    # a window: from 1150 five minutes before
    assert w.step(1020, 12 * MIN).open is False
    assert w.step(940, 13 * MIN) == DetectedWindow(True, 13 * MIN, 210)
    # open while it keeps falling, closed once it is 50 above its lowest
    assert w.step(700, 18 * MIN) == DetectedWindow(True, 13 * MIN, 450)
    assert w.step(740, 19 * MIN).open is True
    assert w.step(750, 20 * MIN) == DetectedWindow(False)
    w.reset()
    assert w.state == DetectedWindow(None)
    # its settings stay
    assert w.step(900, 30 * MIN).open is False
    assert w.step(800, 31 * MIN).open is False


def test_sensor_windows() -> None:
    """Each sensor on its own: the one by the window opens it, the average would not."""
    w = SensorWindows()
    wall, thermostat = "sensor.wall", "climate.thermostat"
    assert w.step({wall: None, thermostat: None}, 0) == DetectedWindow(None)
    assert w.step({wall: 22.4, thermostat: 21.8}, 0) == DetectedWindow(False)
    # the wall sensor falls 1.2 in 4 minutes, the thermostat hardly: their average 0.65
    assert w.step({wall: 21.8, thermostat: 21.8}, 2 * MIN).open is False
    assert w.step({wall: 21.2, thermostat: 21.7}, 4 * MIN) == DetectedWindow(True, 4 * MIN, 1.2)
    # one without a value for a while keeps its own
    assert w.step({wall: None, thermostat: 21.7}, 5 * MIN).open is True
    # a sensor taken out of the room goes with its window
    assert w.step({thermostat: 21.7}, 6 * MIN) == DetectedWindow(False)
    w.reset()
    assert w.state == DetectedWindow(None)


def test_window_with_detected() -> None:
    """The room's own detection is one of its windows."""
    none = WindowState(None)
    assert with_detected(none, None) == none
    assert with_detected(none, DetectedWindow(None)) == none
    assert with_detected(none, DetectedWindow(False)) == WindowState(False)
    opened = with_detected(none, DetectedWindow(True, 500, 1.2))
    assert opened == WindowState(True, (DETECTED,), 500)
    contact = WindowState(True, ("binary_sensor.a",), 300)
    assert with_detected(contact, DetectedWindow(True, 500, 1.2)) == WindowState(
        True, ("binary_sensor.a", DETECTED), 300
    )
    assert with_detected(contact, DetectedWindow(False)) == contact
    # the CO2's under its own name, beside the temperature's
    both = with_detected(opened, DetectedWindow(True, 400, 180), DETECTED_CO2)
    assert both == WindowState(True, (DETECTED, DETECTED_CO2), 400)


def test_presence_holds_after_the_last_sensor_goes_off() -> None:
    """Occupied while one is on, and for the hold time after the last one went off."""
    keeper = PresenceKeeper()
    hold = 10 * MIN
    motion, door = "binary_sensor.motion", "binary_sensor.radar"
    # off all along (after a restart too): empty, no hold
    assert keeper.step([Contact(motion, False, 0)], 1000, hold) == PresenceState(False)
    state = keeper.step([Contact(motion, True, 1010), Contact(door, False, 0)], 1010, hold)
    assert (state.occupied, state.sensors, state.last_seen) == (True, (motion,), None)
    # the last one goes off at 1100: held for 10 minutes from then
    state = keeper.step([Contact(motion, False, 1100), Contact(door, False, 0)], 1105, hold)
    assert (state.occupied, state.sensors) == (True, ())
    assert (state.last_seen, state.held_until) == (1100, 1100 + hold)
    state = keeper.step([Contact(motion, False, 1100)], 1100 + hold - 1, hold)
    assert state.occupied is True
    state = keeper.step([Contact(motion, False, 1100)], 1100 + hold, hold)
    assert (state.occupied, state.last_seen, state.held_until) == (False, 1100, None)
    # no hold: empty as soon as it goes off
    keeper.step([Contact(motion, True, 5000)], 5000, 0)
    assert keeper.step([Contact(motion, False, 5010)], 5010, 0).occupied is False
    # no sensor reports: unknown
    assert keeper.step([Contact(motion, None)], 6000, hold).occupied is None


def test_thermostats_are_saved() -> None:
    config = parse_config(
        {
            "area_id": "office",
            "purifiers": [],
            "thermostat": "t1",
            "ac_units": ["a1", "a1", "t1", "a2"],
            "sensors": [
                {
                    "entity_id": "climate.office",
                    "type": TEMPERATURE,
                    "source": SOURCE_MANUAL,
                    "attribute": "current_temperature",
                }
            ],
        }
    )
    assert config.thermostat == "t1"
    assert config.ac_units == ("a1", "a2")  # once each, never the main thermostat
    assert config.sensors[0].attribute == "current_temperature"
    data = config.as_dict()
    assert data["thermostat"] == "t1"
    assert data["ac_units"] == ["a1", "a2"]
    assert data["sensors"][0]["attribute"] == "current_temperature"
    assert parse_config(data) == config
    # a room without: none; a plain sensor saves no attribute
    plain = parse_config(
        {
            "area_id": "x",
            "purifiers": [],
            "sensors": [{"entity_id": "sensor.t", "type": TEMPERATURE}],
        }
    )
    assert plain.thermostat is None
    assert plain.ac_units == ()
    assert "attribute" not in plain.as_dict()["sensors"][0]
    with pytest.raises(RoomError):
        parse_config({"area_id": "x", "purifiers": [], "thermostat": 3})
    with pytest.raises(RoomError):
        parse_config(
            {
                "area_id": "x",
                "purifiers": [],
                "sensors": [{"entity_id": "climate.x", "type": TEMPERATURE, "attribute": 1}],
            }
        )


def test_an_attribute_sensor_stays_one_when_merged() -> None:
    auto = [RoomSensor("climate.office", TEMPERATURE, attribute="current_temperature")]
    (merged,) = merge_sensors(auto, (), ())
    assert merged == RoomSensor("climate.office", TEMPERATURE, SOURCE_AUTO, "current_temperature")


def test_room_heating() -> None:
    def unit(
        mode: str | None, action: str | None = None, online: bool = True, name: str = "t"
    ) -> Thermo:
        return Thermo(name, online, mode, action)

    assert room_heating(None, []) is None
    assert room_heating(unit("heat", online=False), []) is None
    assert room_heating(unit("heat", "heating"), []) == "heating"
    assert room_heating(unit("heat", "preheating"), []) == "heating"
    assert room_heating(unit("heat", "idle"), []) == "idle"
    assert room_heating(unit("heat"), []) == "idle"  # it does not say
    assert room_heating(unit("off"), []) == "off"
    assert room_heating(None, [unit("cool", "cooling", name="a")]) == "cooling"
    # the main thermostat heating wins; an A/C that heats heats too
    assert room_heating(unit("heat", "heating"), [unit("cool", "cooling", name="a")]) == "heating"
    assert room_heating(unit("off"), [unit("heat", "heating", name="a")]) == "heating"
    # off while each that reports is off; an offline one does not count
    assert (
        room_heating(unit("off"), [unit("off", name="a"), unit(None, online=False, name="b")])
        == "off"
    )
    assert room_heating(unit("off"), [unit("cool", "idle", name="a")]) == "idle"
    # no mode, only an action (a mapped thermostat's heating sensor)
    assert room_heating(unit(None, "off"), []) == "off"


@pytest.mark.parametrize(
    ("device_class", "names", "voc"),
    [
        ("aqi", ("sensor.environment_yellow_voc_index", "Environment Yellow VOC index"), True),
        ("aqi", ("sensor.voc_prusa_enclosure", None), True),
        (None, ("sensor.office_levoit_vital_pet_pro_tvoc", "Office Levoit TVOC"), True),
        (None, ("sensor.office_levoit_vital_pet_pro_tvoc_level", "Office TVOC level"), False),
        ("aqi", ("sensor.aq_mood_aqi_voc_air_quality", "AQI VOC air quality"), False),
        (None, ("sensor.environment_air_quality_voc", None), False),
        ("aqi", ("sensor.outdoor_aqi", "Outdoor AQI"), False),
        ("temperature", ("sensor.voc_board_temperature", None), False),
        (None, ("sensor.vocabulary_count", None), False),
    ],
)
def test_voc_by_name(device_class, names, voc):
    """A VOC index without a VOC device class, by its names; not a level made from it."""
    assert voc_by_name(device_class, *names) is voc


def test_trend_rises_and_settles():
    """0.5 °C up within 15 min rises fast, until the low is out of those minutes."""
    t = TrendTracker()
    assert t.step({"temperature": 21.0}, 0) == {}
    assert t.step({"temperature": 21.4}, 300) == {}
    up = t.step({"temperature": 21.8}, 600)["temperature"]
    assert (up.change, up.minutes) == (0.8, 10)
    # steady: still within 15 min of the low
    assert t.step({"temperature": 21.8}, 840)["temperature"].change == 0.8
    # the low out of the 15 minutes: the value at their start is 21.4
    assert t.step({"temperature": 21.8}, 1260) == {}


def test_trend_falls_and_needs_both_for_pm25():
    """Humidity falls fast; PM2.5 needs 5 µg/m³ and a quarter of its value."""
    t = TrendTracker()
    t.step({"humidity": 60.0, "pm25": 40.0}, 0)
    trends = t.step({"humidity": 54.0, "pm25": 46.0}, 120)
    assert (trends["humidity"].change, trends["humidity"].minutes) == (-6.0, 2)
    assert "pm25" not in trends  # +6 is less than a quarter of 40
    assert t.step({"humidity": 54.0, "pm25": 52.0}, 180)["pm25"].change == 12.0
    t2 = TrendTracker()
    t2.step({"pm25": 4.0}, 0)
    assert t2.step({"pm25": 8.0}, 60) == {}  # +4: twice its value, but under 5
    assert t2.step({"pm25": 9.0}, 120)["pm25"].change == 5.0


def test_trend_forgets_a_missing_value():
    """Without a value its minutes start over."""
    t = TrendTracker()
    t.step({"temperature": 20.0}, 0)
    t.step({}, 60)
    assert t.step({"temperature": 21.0}, 120) == {}
