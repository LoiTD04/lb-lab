"""Ma trận tương thích (docs/design/M0-02-design-lock.md, mục 4).

level V: có số tham chiếu từng dòng, đã tái lập ở M0.
level S: chạy được, không có số tham chiếu từng dòng.
Cấu hình không có trong bảng thì không hỗ trợ.
"""
from dataclasses import dataclass

GROUPS = ("guard2019", "temporal2019", "reserved2021")
NET_POLICIES = ("Fixed-DDQN", "Fixed-DDQN+Guard")
SED_POLICIES = ("SED-P50", "SED-P50+Guard", "SED-P99", "SED-P99+Guard", "RiskOnly")
ORACLE_ONLY = ("LeastWork", "WRR", "RoundRobin")


@dataclass(frozen=True)
class Rule:
    policy: str
    family: str           # oracle_l2 | estimated_ft | none
    router: str           # O | E | -
    guard: str            # O | E | -
    group: str
    level: str
    ref: str | None = None
    note: str | None = None


GUARD_REF = "results/baseline/guard_evaluation/paired.csv"
FT_REF = "results/finetuning_comparison/reference/results/paired.csv"
TEMP_REF = "results/temporal/temporal_evaluation/replays.csv"
CROSS_REF = "results/temporal/crossed_observations/replays.csv"
TRANSFER_REF = "results/temporal/reserved_window_transfer/replays.csv"

# Các ô có số tham chiếu: (policy, family, router, guard, group) -> nguồn
_VERIFIED = {
    ("Fixed-DDQN", "oracle_l2", "O", "-", "guard2019"): GUARD_REF,
    ("Fixed-DDQN", "oracle_l2", "E", "-", "guard2019"): GUARD_REF,
    ("Fixed-DDQN+Guard", "oracle_l2", "O", "O", "guard2019"): GUARD_REF,
    ("Fixed-DDQN+Guard", "oracle_l2", "E", "E", "guard2019"): GUARD_REF,
    ("Fixed-DDQN", "estimated_ft", "E", "-", "guard2019"): FT_REF,
    ("Fixed-DDQN+Guard", "estimated_ft", "E", "E", "guard2019"): FT_REF,
    ("Fixed-DDQN", "oracle_l2", "O", "-", "temporal2019"): CROSS_REF,
    ("Fixed-DDQN", "oracle_l2", "E", "-", "temporal2019"): TEMP_REF,
    ("Fixed-DDQN+Guard", "oracle_l2", "O", "O", "temporal2019"): CROSS_REF,
    ("Fixed-DDQN+Guard", "oracle_l2", "O", "E", "temporal2019"): CROSS_REF,
    ("Fixed-DDQN+Guard", "oracle_l2", "E", "O", "temporal2019"): CROSS_REF,
    ("Fixed-DDQN+Guard", "oracle_l2", "E", "E", "temporal2019"): TEMP_REF,
    ("Fixed-DDQN", "estimated_ft", "E", "-", "temporal2019"): TEMP_REF,
    ("Fixed-DDQN+Guard", "estimated_ft", "E", "E", "temporal2019"): TEMP_REF,
    ("Fixed-DDQN", "oracle_l2", "E", "-", "reserved2021"): TRANSFER_REF,
    ("Fixed-DDQN+Guard", "oracle_l2", "E", "E", "reserved2021"): TRANSFER_REF,
    ("Fixed-DDQN", "estimated_ft", "E", "-", "reserved2021"): TRANSFER_REF,
    ("Fixed-DDQN+Guard", "estimated_ft", "E", "E", "reserved2021"): TRANSFER_REF,
}


def rules() -> list[Rule]:
    out: list[Rule] = []
    for group in GROUPS:
        for family in ("oracle_l2", "estimated_ft"):
            for router in ("O", "E"):
                out.append(_rule("Fixed-DDQN", family, router, "-", group))
                for guard in ("O", "E"):
                    out.append(_rule("Fixed-DDQN+Guard", family, router, guard, group))
        for policy in SED_POLICIES:
            guarded = policy.endswith("+Guard") or policy == "RiskOnly"
            for obs in ("O", "E"):
                level = "V" if group == "guard2019" else "S"
                out.append(Rule(policy, "none", obs, obs if guarded else "-", group, level,
                                GUARD_REF if level == "V" else None))
        for policy in ORACLE_ONLY:
            note = "Baseline bổ sung của demo, không có trong paper" if policy == "RoundRobin" else \
                "Source chỉ có bảng tổng hợp 10 trace (heuristics_validation_summary.csv)"
            out.append(Rule(policy, "none", "O" if policy != "RoundRobin" else "-", "-", group, "S", None, note))
    return out


def _rule(policy, family, router, guard, group) -> Rule:
    ref = _VERIFIED.get((policy, family, router, guard, group))
    return Rule(policy, family, router, guard, group, "V" if ref else "S", ref)


def lookup(policy: str, family: str, router: str, guard: str, group: str) -> Rule | None:
    for r in rules():
        if (r.policy, r.family, r.router, r.guard, r.group) == (policy, family, router, guard, group):
            return r
    return None
