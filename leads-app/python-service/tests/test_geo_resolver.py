from leads.geo.resolver import Area, Resolver, norm, sector_key

R1, R2 = "r-isb", "r-rwp"
AREAS = [
    Area("a1", R1, "G-13", ("g13",), 33.65, 72.97), Area("a2", R1, "G-13/4", (), 33.649, 72.968),
    Area("a3", R1, "DHA", (), 33.54, 73.14), Area("a4", R1, "DHA Phase 2", ("dha 2",), 33.541, 73.145),
    Area("a5", R2, "Bahria Town", (), 33.52, 73.11), Area("a6", R2, "Bahria Town Phase 7", (), 33.495, 73.1),
    Area("a7", R1, "Test Area 123", (), 33.65, 72.97),
]
res = Resolver(AREAS, {"islamabad": R1, "rawalpindi": R2})


def test_exact_and_alias():
    assert res.resolve("Islamabad", "G-13")[1].id == "a1"
    assert res.resolve("Islamabad", "g13")[1].id == "a1"


def test_sector_picks_the_most_specific_configured_level():
    assert sector_key("G-13/4") == ("g-13", "4")
    assert res.resolve("Islamabad", "G-13/4 street 5")[1].id == "a2"
    assert res.resolve("Islamabad", "G 13/2")[1].id == "a1"  # /2 is not configured: parent sector


def test_longest_name_wins_when_contained_in_text_or_title():
    assert res.resolve("Rawalpindi", "Bahria Town Rawalpindi", "7 marla house Bahria Town Phase 7")[1].id == "a6"
    assert res.resolve("Islamabad", "Defence", "1 kanal house DHA Phase 2")[1].id == "a4"


def test_nearest_only_within_range_and_wrong_city_is_left_alone():
    assert res.resolve("Islamabad", "", None, 33.5412, 73.1451)[1].id == "a4"
    assert res.resolve("Islamabad", "", None, 33.9, 73.5)[1] is None
    assert res.resolve("Lahore", "G-13") == ("", None, "")


def test_test_areas_are_never_a_target_and_norm_is_stable():
    assert all(a.id != "a7" for lst in res.by_region.values() for a in lst)
    assert norm("  DHA--Phase 2 ") == "dha phase 2"
