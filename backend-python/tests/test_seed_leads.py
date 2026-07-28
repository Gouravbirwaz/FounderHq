import importlib

seed_leads = importlib.import_module("seed_leads")


def test_coerce_seed_value_normalizes_common_values():
    assert seed_leads._coerce_seed_value("₹10 Cr") == "₹10 Cr"
    assert seed_leads._coerce_seed_value("  ") is None
    assert seed_leads._coerce_seed_value("-") is None
    assert seed_leads._coerce_seed_value(42) == "42"


