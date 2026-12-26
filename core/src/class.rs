//! The three kinds of ship a player can fly near the Earth (E-048). Weapons are the same for
//! all; they differ in size, thrust, turning and how much they bear.
//!
//! [`Class::Kestrel`] is the ship every other number in [`crate::combat`] and [`crate::helm`] is
//! made for: small and nimble. [`Class::Heron`] lies in the middle, [`Class::Albatross`] is slow
//! to turn but takes the most hits. All factors are provisional; what they come from is the
//! contest in `core/tests/class.rs`: against each other no class wins much more than half.
//!
//! **Simplifications**: all have the same ratio of fuel to dry mass and the same engine, so the
//! same Δv; the docking computer flies all of them with the same gentle thrust.

use crate::vec3::Vec3;

/// A kind of ship.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Class {
    /// 66 m, nimble.
    #[default]
    Kestrel,
    /// 140 m, in between.
    Heron,
    /// 214 m, sluggish and tough.
    Albatross,
}

/// A sphere of the hull: place in body axes and radius, m.
pub type Ball = (Vec3, f64);

const fn at(x: f64, y: f64, z: f64, r: f64) -> Ball {
    (Vec3::new(x, y, z), r)
}

/// What the hull touches things with; the sizes follow the models in `app/src/probe3d`.
const KESTREL: [Ball; 9] = [
    at(26.95, 0.0, 0.0, 1.2),
    at(22.6, 0.0, 0.0, 3.3),
    at(16.8, 0.0, 0.0, 4.3),
    at(6.5, 0.0, 0.0, 7.2),
    at(-5.2, 0.0, 0.0, 7.4),
    at(-24.0, 0.0, 0.0, 5.7),
    at(-31.0, 0.0, 0.0, 3.8),
    // Tips of the radiators, above and below
    at(-16.4, 15.0, 0.0, 4.0),
    at(-16.4, -15.0, 0.0, 4.0),
];
const HERON: [Ball; 23] = [
    at(68.4, 0.0, 0.0, 1.5),
    at(62.0, 1.0, 0.0, 4.5),
    at(53.0, 0.5, 0.0, 5.5),
    at(43.0, 0.0, 0.0, 6.5),
    at(32.0, 1.0, 0.0, 9.0),
    at(25.0, 11.0, 0.0, 9.0),
    at(11.8, -3.9, 6.5, 11.4),
    at(11.8, -3.9, -6.5, 11.4),
    at(9.0, 9.5, 8.0, 12.5),
    at(9.0, 9.5, -8.0, 12.5),
    at(-9.5, -3.5, 10.5, 12.5),
    at(-9.5, -3.5, -10.5, 12.5),
    at(-11.0, 14.0, 5.0, 11.2),
    at(-11.0, 14.0, -5.0, 11.2),
    at(-26.5, 1.2, 12.1, 12.0),
    at(-26.5, 1.2, -12.1, 12.0),
    at(-42.6, 0.7, 24.6, 10.1),
    at(-42.6, 0.7, -24.6, 10.1),
    at(-44.3, 0.6, 7.1, 10.9),
    at(-44.3, 0.6, -7.1, 10.9),
    at(-56.6, 0.5, 17.1, 8.1),
    at(-56.6, 0.5, -17.1, 8.1),
    at(-61.0, 0.0, 0.0, 9.2),
];
const ALBATROSS: [Ball; 29] = [
    at(106.4, 0.0, 0.0, 1.7),
    at(100.0, 7.5, 0.0, 7.5),
    at(100.0, -5.0, 0.0, 7.5),
    at(97.5, -23.0, 0.0, 10.0),
    at(86.0, -26.5, 0.0, 9.5),
    at(89.0, -5.0, 0.0, 12.0),
    at(80.3, 7.0, 3.5, 11.0),
    at(80.3, 7.0, -3.5, 11.0),
    at(70.0, -26.0, 0.0, 11.0),
    at(57.9, -24.5, 0.0, 13.0),
    at(66.0, -1.0, 5.0, 12.5),
    at(66.0, -1.0, -5.0, 12.5),
    at(50.0, 4.0, 5.5, 14.0),
    at(50.0, 4.0, -5.5, 14.0),
    at(32.0, 23.2, 4.0, 15.0),
    at(32.0, 23.2, -4.0, 15.0),
    at(27.5, -3.2, 4.0, 15.9),
    at(27.5, -3.2, -4.0, 15.9),
    at(23.0, -23.5, 0.0, 16.0),
    at(-0.9, 9.0, 4.5, 16.0),
    at(-0.9, 9.0, -4.5, 16.0),
    at(-4.4, -21.0, 0.0, 16.5),
    at(-31.8, -14.0, 0.0, 19.0),
    at(-31.9, 13.5, 0.0, 18.5),
    at(-62.3, 3.7, 21.0, 16.5),
    at(-62.3, 3.7, -21.0, 16.5),
    at(-68.0, 3.0, 0.0, 18.0),
    at(-88.0, 3.5, 19.0, 17.5),
    at(-88.0, 3.5, -19.0, 17.5),
];

/// Where rounds and missiles hit; fewer and rounder than the above.
const KESTREL_TARGET: [Ball; 4] = [
    at(20.0, 0.0, 0.0, 9.0),
    at(4.0, 0.0, 0.0, 9.0),
    at(-12.0, 0.0, 0.0, 9.0),
    at(-28.0, 0.0, 0.0, 9.0),
];
const HERON_TARGET: [Ball; 9] = [
    at(56.0, 0.0, 0.0, 9.0),
    at(38.0, 0.0, 0.0, 9.0),
    at(18.0, 3.0, 0.0, 14.0),
    at(-4.0, 3.0, 9.0, 14.0),
    at(-4.0, 3.0, -9.0, 14.0),
    at(-28.0, 0.0, 11.0, 13.0),
    at(-28.0, 0.0, -11.0, 13.0),
    at(-50.0, 0.0, 20.0, 12.0),
    at(-50.0, 0.0, -20.0, 12.0),
];
const ALBATROSS_TARGET: [Ball; 12] = [
    at(95.0, -8.0, 0.0, 14.0),
    at(75.0, -20.0, 0.0, 15.0),
    at(72.0, 2.0, 0.0, 14.0),
    at(50.0, -12.0, 0.0, 18.0),
    at(32.0, 20.0, 0.0, 18.0),
    at(22.0, -16.0, 0.0, 20.0),
    at(-4.0, 0.0, 0.0, 22.0),
    at(-32.0, 0.0, 0.0, 24.0),
    at(-60.0, 2.0, 20.0, 17.0),
    at(-60.0, 2.0, -20.0, 17.0),
    at(-88.0, 3.0, 20.0, 17.0),
    at(-88.0, 3.0, -20.0, 17.0),
];

impl Class {
    /// All of them, from the smallest up.
    pub const ALL: [Self; 3] = [Self::Kestrel, Self::Heron, Self::Albatross];

    /// Distance of the docking port at the nose from the middle, m.
    #[must_use]
    pub const fn port(self) -> f64 {
        match self {
            Self::Kestrel => 28.2,
            Self::Heron => 70.0,
            Self::Albatross => 108.2,
        }
    }

    /// Length, m.
    #[must_use]
    pub const fn length(self) -> f64 {
        match self {
            Self::Kestrel => 66.0,
            Self::Heron => 139.8,
            Self::Albatross => 214.2,
        }
    }

    /// Main engine and side engines, as a share of the Kestrel's thrust per mass.
    #[must_use]
    pub const fn thrust(self) -> (f64, f64) {
        match self {
            Self::Kestrel => (1.0, 1.0),
            Self::Heron => (0.85, 0.7),
            Self::Albatross => (0.65, 0.42),
        }
    }

    /// Turning acceleration and rate, as a share of the Kestrel's.
    #[must_use]
    pub const fn turning(self) -> (f64, f64) {
        match self {
            Self::Kestrel => (1.0, 1.0),
            Self::Heron => (0.5, 0.75),
            Self::Albatross => (0.24, 0.5),
        }
    }

    /// Mass against the Kestrel's; counts when ships touch. Everywhere else fuel and mass are
    /// those of a Kestrel, because all have the same share of fuel.
    #[must_use]
    pub const fn heft(self) -> f64 {
        match self {
            Self::Kestrel => 1.0,
            Self::Heron => 4.0,
            Self::Albatross => 11.0,
        }
    }

    /// How much of the hull a hit takes, as a share of what the Kestrel loses. Little is
    /// enough: a missile takes a good third of a Kestrel, so three finish it and not the others.
    #[must_use]
    pub const fn harm(self) -> f64 {
        match self {
            Self::Kestrel => 1.0,
            Self::Heron => 0.96,
            Self::Albatross => 0.84,
        }
    }

    /// The hull as spheres for contact with walls and other ships.
    #[must_use]
    pub const fn hull(self) -> &'static [Ball] {
        match self {
            Self::Kestrel => &KESTREL,
            Self::Heron => &HERON,
            Self::Albatross => &ALBATROSS,
        }
    }

    /// The hull as a target.
    #[must_use]
    pub const fn target(self) -> &'static [Ball] {
        match self {
            Self::Kestrel => &KESTREL_TARGET,
            Self::Heron => &HERON_TARGET,
            Self::Albatross => &ALBATROSS_TARGET,
        }
    }
}
