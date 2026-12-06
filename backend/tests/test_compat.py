from app.registry import compat


def test_rules_unique():
    keys = [(r.policy, r.family, r.router, r.guard, r.group) for r in compat.rules()]
    assert len(keys) == len(set(keys))


def test_verified_cells_from_m0():
    # Các ô đã tái lập ở M0 (docs/acceptance/M0-01-reproduction.md)
    assert compat.lookup("Fixed-DDQN+Guard", "oracle_l2", "E", "E", "temporal2019").level == "V"
    assert compat.lookup("Fixed-DDQN+Guard", "oracle_l2", "O", "E", "temporal2019").level == "V"
    assert compat.lookup("Fixed-DDQN+Guard", "estimated_ft", "E", "E", "guard2019").level == "V"
    assert compat.lookup("SED-P99+Guard", "none", "E", "E", "guard2019").level == "V"
    assert compat.lookup("Fixed-DDQN", "oracle_l2", "E", "-", "reserved2021").level == "V"


def test_supported_but_not_verified():
    assert compat.lookup("Fixed-DDQN+Guard", "oracle_l2", "O", "E", "guard2019").level == "S"
    assert compat.lookup("SED-P99", "none", "O", "-", "temporal2019").level == "S"


def test_oracle_only_heuristics():
    for policy in ("LeastWork", "WRR"):
        assert compat.lookup(policy, "none", "O", "-", "guard2019") is not None
        assert compat.lookup(policy, "none", "E", "-", "guard2019") is None
    rr = compat.lookup("RoundRobin", "none", "-", "-", "guard2019")
    assert rr.level == "S" and "bổ sung" in rr.note


def test_no_sed_p95():
    assert not any("P95" in r.policy for r in compat.rules())
