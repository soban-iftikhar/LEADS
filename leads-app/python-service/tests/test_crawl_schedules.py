"""Admin crawl schedules (DR-61): next run times and the options handed to a spider."""

from datetime import UTC, datetime

import pytest

from leads.crawl import runs, schedules


@pytest.mark.parametrize(("repeat", "now", "expected"), [
    # Karachi = UTC+5: 10:30 UTC is 15:30 PKT
    ("EVERY_2H", datetime(2026, 12, 18, 10, 30, tzinfo=UTC), datetime(2026, 12, 18, 11, 0, tzinfo=UTC)),   # 16:00 PKT
    ("EVERY_3H", datetime(2026, 12, 18, 10, 30, tzinfo=UTC), datetime(2026, 12, 18, 13, 0, tzinfo=UTC)),   # 18:00 PKT
    ("EVERY_6H", datetime(2026, 12, 18, 10, 30, tzinfo=UTC), datetime(2026, 12, 18, 13, 0, tzinfo=UTC)),   # 18:00 PKT
    ("EVERY_2H", datetime(2026, 12, 18, 11, 0, tzinfo=UTC), datetime(2026, 12, 18, 13, 0, tzinfo=UTC)),    # strictly after
    ("DAILY_3AM", datetime(2026, 12, 18, 10, 30, tzinfo=UTC), datetime(2026, 12, 18, 22, 0, tzinfo=UTC)),  # 03:00 PKT next day
    ("DAILY_3AM", datetime(2026, 12, 17, 21, 0, tzinfo=UTC), datetime(2026, 12, 17, 22, 0, tzinfo=UTC)),   # 02:00 PKT -> 03:00
])
def test_next_run_matches_the_panel(repeat, now, expected):
    assert schedules.next_run(repeat, now) == expected


def test_a_long_missed_run_is_not_made_up():
    due = datetime(2026, 12, 18, 10, 0, tzinfo=UTC)
    assert schedules.still_due(due, due)
    assert schedules.still_due(due, datetime(2026, 12, 18, 10, 59, tzinfo=UTC))
    assert not schedules.still_due(due, datetime(2026, 12, 18, 11, 1, tzinfo=UTC))


def test_spider_command_without_options_is_the_nightly_crawl():
    cmd = runs.spider_command("r1", "ilaan", 26)
    assert cmd[-7:] == ["ilaan", "-a", "full_scrape=true", "-a", "since_hours=26", "-a", "run_id=r1"]
    assert not any(a.startswith(("city=", "category=", "purpose=", "max_records=")) for a in cmd)


def test_spider_command_carries_a_schedules_options():
    opts = schedules.options_of("Islamabad", "house", "sale", 50, None)
    cmd = runs.spider_command("r1", "ilaan", 26, opts)
    args = [cmd[i + 1] for i, a in enumerate(cmd) if a == "-a"]
    assert args == ["full_scrape=true", "city=Islamabad", "category=house", "purpose=sale", "max_records=50", "run_id=r1"]


def test_spider_command_keeps_a_schedules_window():
    cmd = runs.spider_command("r1", "olx", 26, schedules.options_of(None, None, None, None, 168))
    assert "since_hours=168" in cmd and "since_hours=26" not in cmd
