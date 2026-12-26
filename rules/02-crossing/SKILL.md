# Interleaved trips

Tailgate policy 1.0 • Assignment

STRICT CROSSING. If a crate enters at a and leaves at b, and another enters at c and leaves at d, the order a < c < b < d forces different lanes. At b the crate for d would still block the door. Exchange the names for the reverse order. A shared endpoint alone never forces different lanes.

Join each pair that must be separated. If a closed chain contains an odd number of such pairs, two lanes cannot satisfy the chain. Report the crate IDs in cycle order and include the edge from the last ID back to the first. A long chain can fail even when no triangle exists. Without an odd cycle the two-color assignment still needs a per-lane capacity check.
