//! Authoritative simulation core (Stufe 1): time scales, analytic ephemerides, Chebyshev
//! ephemeris format SGEPH, the 1D travel planner, trips between bodies, flight under gravity
//! (AP-04), the Moon and the
//! Earth–Moon region with its places and voyages (AP-12a).
//!
//! Conventions (see `CLAUDE.md`):
//! * SI units everywhere, as newtypes from [`units`] at the public interfaces, `f64` inside.
//! * Internal time is [`units::Et`], TDB seconds since J2000. UTC only at the edges.
//! * States are heliocentric, equatorial ICRF/J2000.
//! * Transcendental functions come from `libm`, never from `std`, so results are identical
//!   on every platform (enforced by `clippy.toml`).
//! * Physically impossible requests return `Err` with a reason, never panic.

#![warn(missing_docs)]

pub mod arena;
pub mod arsenal;
pub mod boarding;
pub mod body;
pub mod bots;
pub mod chart;
pub mod chebyshev;
pub mod civil;
pub mod class;
pub mod combat;
pub mod condition;
pub mod constants;
pub mod country;
pub mod determinism;
pub mod ephemeris;
pub mod flight;
pub mod folk;
pub mod game;
pub mod gateway;
pub mod helm;
pub mod inside;
pub mod limbs;
pub mod moon;
pub mod passage;
pub mod person;
pub mod pilot;
pub mod planner;
pub mod rail;
pub mod region;
pub mod rng;
pub mod scene;
pub mod scenery;
pub mod school;
pub mod sight;
pub mod sortie;
pub mod station;
pub mod stealth;
pub mod time;
pub mod trade;
pub mod traffic;
pub mod trial;
pub mod trip;
pub mod troupe;
pub mod units;
pub mod universe;
pub mod vec3;
pub mod voyage;
pub mod waves;
pub mod wear;
pub mod weight;

pub use ephemeris::{
    AnalyticEphemeris, Body, Ephemeris, EphemerisError, distance_between, state_ecliptic,
};
pub use units::{
    Et, Kilograms, Meters, MetersPerSecond, MetersPerSecondSquared, Radians, Seconds, UnixTime,
};
pub use vec3::{StateVector, Vec3};
