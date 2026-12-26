# Space along the route

Tailgate policy 1.0 • Capacity

LANE DEPTH. At the end of stop i a crate is on board exactly when pickup <= i < delivery. Count loads after each stop. If either lane exceeds its depth, that assignment fails. Using fewer than twice the depth in total is insufficient to approve a plan.

Every connected group of forced separations can be flipped as a whole. An isolated crate forms its own group. Try all relative orientations, fixing the first group because the two lanes are interchangeable. On failure report one overloaded lane and the stop for every orientation. A graph with no odd cycle can still leave three crates forced together in a lane that holds two.
