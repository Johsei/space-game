//! Passages between the Earth and the Moon (AP-36a, E-075): what can be chosen, and how one under
//! way stands. Translation only.

use sim::helm::TANK;
use sim::passage::{Course, Departure, Hindrance, Leg, Pace};
use sim::sortie::State;
use sim::station::Station;
use sim::time::et_to_unix;
use sim::units::{Et, Seconds};

use crate::pilot::Vector;
use crate::sortie::{SortieOrbit, SortieStation};

/// How to fly.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum PassagePace {
    /// The engine burns all the way, 1 g.
    Fast,
    /// The same with little push.
    Gentle,
    /// Two short burns and a long way without weight between them; takes the least fuel.
    Coasting,
}

impl From<Pace> for PassagePace {
    fn from(p: Pace) -> Self {
        match p {
            Pace::Fast => Self::Fast,
            Pace::Gentle => Self::Gentle,
            Pace::Coasting => Self::Coasting,
        }
    }
}

/// Why the ship cannot leave.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum PassageHindrance {
    /// The goal is at the same body.
    Here,
    /// Too far from every station.
    Far,
    /// Too close to a station.
    Close,
    /// Too fast against the stations.
    Fast,
    /// Not enough fuel.
    Fuel,
    /// There is no way, or not now.
    NoWay,
}

impl From<Hindrance> for PassageHindrance {
    fn from(h: Hindrance) -> Self {
        match h {
            Hindrance::Here => Self::Here,
            Hindrance::Far => Self::Far,
            Hindrance::Close => Self::Close,
            Hindrance::Fast => Self::Fast,
            Hindrance::Fuel => Self::Fuel,
            Hindrance::NoWay => Self::NoWay,
        }
    }
}

/// What a ship does on its way.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum PassageLeg {
    /// Out of the port and away from the station; the engine waits for its moment.
    Leaving,
    /// Speeding up.
    Burn,
    /// Engine off.
    Coast,
    /// Engine off, the ship turns round.
    Flip,
    /// Slowing down.
    Braking,
    /// Over.
    There,
}

impl From<Leg> for PassageLeg {
    fn from(l: Leg) -> Self {
        match l {
            Leg::Leaving => Self::Leaving,
            Leg::Burn => Self::Burn,
            Leg::Coast => Self::Coast,
            Leg::Flip => Self::Flip,
            Leg::Braking => Self::Braking,
            Leg::There => Self::There,
        }
    }
}

/// One way to fly there, if one left right now.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct PassageOffer {
    /// How.
    pub pace: PassagePace,
    /// Why not; then the numbers mean nothing.
    pub hindrance: Option<PassageHindrance>,
    /// Ignition, Unix time in seconds.
    pub ignition_unix_s: f64,
    /// At rest before the station.
    pub arrive_unix_s: f64,
    /// Push of the engine, m/s².
    pub push_m_per_s2: f64,
    /// From now to the end, s.
    pub long_s: f64,
    /// Without weight in between, s.
    pub weightless_s: f64,
    /// Fuel left at the end, share of a full tank.
    pub fuel_left: f64,
}

/// A passage under way. Times count from now on, s; what is over is negative.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct PassageView {
    /// Where to.
    pub goal: SortieStation,
    /// What the ship does.
    pub leg: PassageLeg,
    /// Ignition.
    pub ignition_s: f64,
    /// End of the first burn.
    pub burn_end_s: f64,
    /// The ship turns round.
    pub flip_s: f64,
    /// Begin of the second.
    pub braking_s: f64,
    /// At rest before the station.
    pub arrive_s: f64,
    /// The same, Unix time in seconds.
    pub arrive_unix_s: f64,
    /// Share of the time that is over, 0 to 1.
    pub done: f64,
    /// How far it is yet, m.
    pub left_m: f64,
    /// It may still be called off.
    pub can_call_off: bool,
}

pub(crate) fn view(c: &Course, now: Et) -> PassageView {
    let (p, v) = (&c.passage, &c.voyage);
    let leg = c.fix(now).leg;
    let to = |et: Et| (et - now).0;
    PassageView {
        goal: p.goal.into(),
        leg: leg.into(),
        ignition_s: to(p.ignition),
        burn_end_s: to(v.burn_end),
        flip_s: to(v.flip_start()),
        braking_s: to(v.braking_start),
        arrive_s: to(p.arrive),
        arrive_unix_s: et_to_unix(p.arrive).0,
        done: ((now - p.depart).0 / (p.arrive - p.depart).0).clamp(0.0, 1.0),
        left_m: c.left(now).0,
        can_call_off: leg == Leg::Leaving,
    }
}

/// The passage of ship `i`, if it is on one.
pub(crate) fn view_of(s: &State, i: usize) -> Option<PassageView> {
    let course = s.flights[i].passage.as_ref()?;
    Some(view(course, s.universe? + s.time))
}

/// All ways to fly from here to `goal`. Takes some milliseconds each.
pub(crate) fn offers(s: &State, i: usize, goal: Station) -> Vec<PassageOffer> {
    let may = s.may_depart(i, goal);
    let from: Departure = s.departure(i);
    let now = s.universe.map_or(Et(0.0), |began| began + s.time);
    let offer = |pace: Pace| {
        let none = PassageOffer {
            pace: pace.into(),
            hindrance: None,
            ignition_unix_s: 0.0,
            arrive_unix_s: 0.0,
            push_m_per_s2: 0.0,
            long_s: 0.0,
            weightless_s: 0.0,
            fuel_left: 0.0,
        };
        match may.and_then(|()| from.plan(goal, pace, now)) {
            Err(why) => PassageOffer {
                hindrance: Some(why.into()),
                ..none
            },
            Ok(c) => PassageOffer {
                ignition_unix_s: et_to_unix(c.passage.ignition).0,
                arrive_unix_s: et_to_unix(c.passage.arrive).0,
                push_m_per_s2: c.passage.acceleration.0,
                long_s: (c.passage.arrive - now).0,
                weightless_s: (c.voyage.braking_start - c.voyage.burn_end).0,
                fuel_left: c.fuel(c.passage.arrive).0 / TANK.0,
                ..none
            },
        }
    };
    Pace::ALL.map(offer).to_vec()
}

/// The way as a line, as [`SortieOrbit`] shows an orbit: it has no lowest and no highest point.
pub(crate) fn line(points: Vec<sim::Vec3>, arrive: Seconds) -> SortieOrbit {
    SortieOrbit {
        low_m: 0.0,
        high_m: None,
        period_s: None,
        to_low_s: arrive.0,
        to_high_s: None,
        low_at: Vector::from(sim::Vec3::ZERO),
        high_at: None,
        points: points.into_iter().map(Into::into).collect(),
        burns: false,
    }
}
