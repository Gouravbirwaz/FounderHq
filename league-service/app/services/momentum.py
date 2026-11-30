"""Community Support & Momentum analytics for Startup League.

Momentum reflects free Credits backed, unique backers, and expressed interest over time.
It is kept strictly separate from verified fundamentals (League score).
"""

from datetime import datetime, timedelta, timezone
from typing import Iterable
import math

from app.models.league import Backing, EntryInterest, LeagueEntry


def _aware(dt: datetime | None, fallback: datetime) -> datetime:
    if dt is None:
        return fallback
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def compute_momentum_series(
    entry: LeagueEntry,
    backings: Iterable[Backing],
    interests: Iterable[EntryInterest],
    window: str = "7D",
) -> dict:
    """Compute live Momentum Index, period % delta, cumulative metrics, and bucketed chart points."""
    now = datetime.now(timezone.utc)
    created = _aware(entry.created_at, now)
    goal = max(1, int(entry.support_goal_credits or 1000))

    window_norm = (window or "7D").upper()
    span_map = {
        "24H": (timedelta(hours=24), 16),
        "7D": (timedelta(days=7), 16),
        "30D": (timedelta(days=30), 16),
        "SEASON": (max(timedelta(hours=24), now - created), 16),
    }
    span, bucket_count = span_map.get(window_norm, (timedelta(days=7), 16))
    start_ts = now - span
    bucket_secs = max(60.0, span.total_seconds() / bucket_count)

    back_list = sorted(backings, key=lambda b: _aware(b.created_at, now))
    int_list = sorted(interests, key=lambda i: _aware(i.created_at, now))

    # Baseline counts prior to window start
    prior_credits = sum(int(b.credits) for b in back_list if _aware(b.created_at, now) < start_ts)
    prior_backers = {b.user_id for b in back_list if _aware(b.created_at, now) < start_ts}
    prior_interests = sum(1 for i in int_list if _aware(i.created_at, now) < start_ts)

    def _calc_index(cum_credits: int, unique_backers: int, interest_cnt: int, idle_steps: int) -> float:
        goal_ratio = min(2.0, cum_credits / float(goal))
        credit_lift = math.sqrt(max(0, cum_credits)) * 1.45
        backer_lift = unique_backers * 3.5
        interest_lift = interest_cnt * 1.8
        progress_lift = goal_ratio * 18.0
        # Gentle drag on stale buckets with zero new activity so chart moves downward during inactivity
        inactivity_drag = min(14.0, idle_steps * 0.85) if (cum_credits > 0 or interest_cnt > 0) else 0.0
        idx = 100.0 + credit_lift + backer_lift + interest_lift + progress_lift - inactivity_drag
        return round(max(10.0, idx), 2)

    points: list[dict] = []
    cum_credits = prior_credits
    seen_backers = set(prior_backers)
    cum_interests = prior_interests
    idle_steps = 0

    for b_idx in range(bucket_count):
        b_start = start_ts + timedelta(seconds=b_idx * bucket_secs)
        b_end = start_ts + timedelta(seconds=(b_idx + 1) * bucket_secs) if b_idx < bucket_count - 1 else now + timedelta(seconds=1)

        step_credits = 0
        for b in back_list:
            ts = _aware(b.created_at, now)
            if b_start <= ts < b_end:
                step_credits += int(b.credits)
                seen_backers.add(b.user_id)

        step_interests = 0
        for it in int_list:
            ts = _aware(it.created_at, now)
            if b_start <= ts < b_end:
                step_interests += 1

        cum_credits += step_credits
        cum_interests += step_interests

        if step_credits == 0 and step_interests == 0:
            idle_steps += 1
        else:
            idle_steps = max(0, idle_steps - 1)

        momentum_val = _calc_index(cum_credits, len(seen_backers), cum_interests, idle_steps)

        if window_norm == "24H":
            label = b_start.strftime("%H:%M")
        else:
            label = b_start.strftime("%b %d")

        points.append(
            {
                "label": label,
                "credits_delta": step_credits,
                "credits_cumulative": cum_credits,
                "interest_cumulative": cum_interests,
                "momentum": momentum_val,
                "goal_pct": round(min(100.0, (cum_credits / float(goal)) * 100.0), 1),
            }
        )

    start_mom = points[0]["momentum"] if points else 100.0
    latest_mom = points[-1]["momentum"] if points else 100.0
    delta_pct = round(((latest_mom - start_mom) / start_mom) * 100.0, 2) if start_mom > 0 else 0.0

    total_credits = sum(int(b.credits) for b in back_list)
    total_backers = len({b.user_id for b in back_list})
    total_interests = len(int_list)

    recent_feed = [
        {
            "credits": int(b.credits),
            "created_at": _aware(b.created_at, now).isoformat(),
        }
        for b in sorted(back_list, key=lambda x: _aware(x.created_at, now), reverse=True)[:10]
    ]

    return {
        "total_credits_backed": total_credits,
        "backer_count": total_backers,
        "interest_count": total_interests,
        "support_goal_credits": goal,
        "goal_completion_pct": round(min(100.0, (total_credits / float(goal)) * 100.0), 1),
        "momentum_index": latest_mom,
        "momentum_delta_pct": delta_pct,
        "history": points,
        "recent_support_feed": recent_feed,
    }
