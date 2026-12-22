#!/usr/bin/env python3
"""Study for docs/KONZEPT-LANDUNG.md: how hard and how long is an entry into an atmosphere?

A throwaway estimate, not part of the game: point mass with drag and lift in a plane, round
planet that does not turn, exponential atmosphere, no engine. Run: python3 tools/entry_study.py
"""
import math

G0 = 9.80665
# gravitational parameter, radius, density at the ground, scale height, top (rounded textbook values)
WORLDS = {
    "Erde": (3.986004e14, 6371e3, 1.225, 7.4e3, 120e3),
    "Mars": (4.2828e13, 3389.5e3, 0.020, 11.1e3, 125e3),
    "Titan": (8.978e12, 2574.7e3, 5.4, 20e3, 500e3),
}


def entry(world, speed, angle_deg, load, lift, stop):
    """Flies until the ground or `stop` m/s. `load` is m/(cd A) in kg/m2, `lift` is L/D.
    The lift points up until the path is level, then it is rolled to the side."""
    mu, radius, rho0, scale, top = WORLDS[world]
    y = (top, speed, math.radians(angle_deg), 0.0)
    dt, t, hot = 0.1, 0.0, 0.0
    peak_g = peak_q = (0.0, 0.0)

    def drag(h, v):
        return rho0 * math.exp(-h / scale) * v * v / 2 / load

    def rate(y, up):
        h, v, a, _ = y
        r = radius + h
        g = mu / r / r
        d = drag(h, v)
        return (v * math.sin(a), -d - g * math.sin(a), d * up / v + (v / r - g / v) * math.cos(a),
                v * math.cos(a) * radius / r)

    def step(y, k, c):
        return tuple(p + c * q for p, q in zip(y, k))

    while y[0] > 0 and y[1] > stop and t < 20_000:
        h, v, a, _ = y
        up = lift if a < 0 else 0.0
        felt = drag(h, v) * math.hypot(1, lift) / G0
        # Sutton-Graves for a nose radius of 2 m, W/cm2 (constant for air)
        heat = 1.83e-4 * math.sqrt(rho0 * math.exp(-h / scale) / 2) * v**3 / 1e4
        peak_g = max(peak_g, (felt, h))
        peak_q = max(peak_q, (heat, h))
        hot += dt if heat > 5 else 0
        k1 = rate(y, up)
        k2 = rate(step(y, k1, dt / 2), up)
        k3 = rate(step(y, k2, dt / 2), up)
        k4 = rate(step(y, k3, dt), up)
        y = tuple(p + dt / 6 * (a1 + 2 * b + 2 * c + d) for p, a1, b, c, d in zip(y, k1, k2, k3, k4))
        t += dt
    return (f"{world:5} {speed:5} m/s {angle_deg:5}° {load:5} kg/m2 L/D {lift}: max {peak_g[0]:.1f} g in {peak_g[1] / 1e3:.0f} km, "
            f"{peak_q[0]:.0f} W/cm2 in {peak_q[1] / 1e3:.0f} km, glowing {hot / 60:.0f} min, whole {t / 60:.0f} min, "
            f"ends at {y[1]:.0f} m/s in {max(0, y[0]) / 1e3:.0f} km"), peak_g[0]


def main():
    # Allen and Eggers: peak of a steep fall without lift is v^2 sin(a) / (2 e H), whatever the load
    formula = 7800**2 * math.sin(math.radians(30)) / (2 * math.e * 7.4e3) / G0
    print(f"check: {entry('Erde', 7800, -30, 3000, 0, 300)[1]:.1f} g, formula {formula:.1f} g")
    for case in [("Erde", 7800, -1.5, 2000, 0.0, 300), ("Erde", 7800, -1.5, 2000, 0.3, 300), ("Erde", 7800, -1.5, 2000, 1.0, 300),
                 ("Erde", 7800, -1.5, 500, 0.3, 300), ("Mars", 3500, -3, 2000, 0.3, 300), ("Mars", 3500, -3, 500, 0.3, 300),
                 ("Mars", 5900, -12, 500, 0.3, 300), ("Titan", 1600, -10, 500, 0.3, 30)]:
        print(entry(*case)[0])
    # Speed that lifts off again: circular orbit in 100-200 km plus an allowance for losses
    for name, dv in [("Mond", 1_900), ("Mars", 4_100), ("Titan", 2_400), ("Erde", 9_400)]:
        print(f"{name}: {dv} m/s, mass ratio {math.exp(dv / 4_400):.1f} chemical, {math.exp(dv / 9_000):.1f} nuclear thermal")
    # Jet power = thrust * exhaust speed / 2 for one tonne at 1 g with 2,000 km/s
    print(f"main drive: {1000 * G0 * 2e6 / 2 / 1e9:.0f} GW per tonne at 1 g")


main()
