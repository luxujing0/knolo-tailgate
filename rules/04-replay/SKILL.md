# Replaying the handoff

Tailgate policy 1.0 • Verification

PLAN REPLAY. At each stop pop all due crates from the rear, then push pickups in descending delivery order. Use ascending crate ID for equal destinations. Write the two lanes front to rear and record each move. The last position is at the door. Both lanes must finish empty.

This order works for a feasible assignment. If a later pickup inside one lane outlasted an earlier crate still on board, their endpoints would strictly interleave. Equal pickup times are settled by loading later deliveries first. Equal deliveries can leave together. Check the actual moves against the input. Changing a destination creates a different question and requires fresh authorization from the customer.
