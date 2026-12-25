//! The player as a person (E-055): at the helm, or on foot in a ship or station.
//!
//! Everybody who flies a ship is one person. A person belongs to a *place*, the ship or station
//! they are in, and everything about them counts in its axes, see [`crate::inside`]: whoever stands
//! in a ship moves with it without anybody calculating that. Through a port that is docked one
//! walks from one place into the other, also onto the ships of other players.
//!
//! While nobody sits at the helm the ship's computer flies as if the player were away
//! ([`State::unattended`]). Nobody is ever stranded: if the ship one is on is lost or leaves the
//! world, one is back at one's own helm.

use crate::constants::PI;
use crate::inside::{Joint, Plan, locals, ship, station, turned};
use crate::pilot::{Attitude, Port, STEP, Station};
use crate::sortie::{Phase, State};
use crate::station::spoke;
use crate::vec3::Vec3;

/// Fastest one runs, m/s.
pub const RUN: f64 = 4.2;
/// How quickly the feet follow the wish, 1/s.
const GRIP: f64 = 9.0;
/// Speed of the lifts, m/s.
pub const LIFT: f64 = 3.0;
/// People farther away than this are not in sight, m.
const SIGHT: f64 = 60.0;
/// From this far one can take the seat at the helm, m.
pub const SEAT_REACH: f64 = 1.9;

/// Where a person is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Place {
    /// In the ship with this number.
    Ship(u32),
    /// In the parts of a station that do not turn.
    Station(Station),
}

/// A person. All in the axes of the place.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Person {
    /// The ship or station they are in.
    pub place: Place,
    /// Where the feet are, m.
    pub r: Vec3,
    /// How they move, m/s.
    pub v: Vec3,
    /// Where they look, rad as in [`spoke`]: 0 to the nose, growing to the left.
    pub heading: f64,
    /// What the ports they have gone through have turned them by: added to [`Walk::facing`].
    pub turned: f64,
    /// At the helm of their own ship.
    pub seated: bool,
    /// On the lift, to this height.
    pub lift: Option<f64>,
}

/// What somebody on foot wants.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Walk {
    /// Forwards, -1..1 of [`RUN`].
    pub ahead: f64,
    /// To the right.
    pub aside: f64,
    /// Where they look, rad, as if no port had ever turned them.
    pub facing: f64,
}

/// A place next to a person's, see [`State::neighbours_of`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Neighbour {
    /// Which one.
    pub place: Place,
    /// Something at `p` there is at `turned(p, angle) + at` here.
    pub angle: f64,
    /// Its origin.
    pub at: Vec3,
}

/// Somebody in sight, see [`State::people_near`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Someone {
    /// The number of a player's ship, or of somebody who belongs to the station.
    pub who: Result<u32, u8>,
    /// Where their feet are, in the axes of the one who looks.
    pub r: Vec3,
    /// How they move, m/s.
    pub v: Vec3,
    /// Where they look, rad.
    pub heading: f64,
    /// At the helm of the ship they are in.
    pub seated: bool,
}

/// An angle between -π and π.
#[must_use]
pub fn wrapped(a: f64) -> f64 {
    a - 2.0 * PI * ((a + PI) / (2.0 * PI)).floor()
}

impl Person {
    /// At the helm of the ship with this number.
    #[must_use]
    pub const fn at_helm(ship: u32) -> Self {
        Self {
            place: Place::Ship(ship),
            r: Vec3::ZERO,
            v: Vec3::ZERO,
            heading: 0.0,
            turned: 0.0,
            seated: true,
            lift: None,
        }
    }

    /// Goes through a port that turns everything by `angle`.
    fn cross(&mut self, place: Place, r: Vec3, angle: f64) {
        self.place = place;
        self.r = r;
        self.v = turned(self.v, angle);
        self.heading = wrapped(self.heading + angle);
        self.turned = wrapped(self.turned + angle);
    }
}

impl State {
    /// The plan of a place; `None` if the ship is not there.
    #[must_use]
    pub fn plan(&self, place: Place) -> Option<&'static Plan> {
        match place {
            Place::Station(s) => Some(station(s)),
            Place::Ship(id) => {
                let i = self.fight.index(id)?;
                Some(ship(self.fight.crafts[i].ship.class))
            }
        }
    }

    /// The ship with a player that is docked here.
    fn docked_at(&self, port: Port) -> Option<usize> {
        let here = |f: &crate::sortie::Flight| f.phase == Phase::Docked(port);
        self.flights.iter().position(here)
    }

    /// How ship `i` lies against its station, if it is docked.
    fn joint(&self, i: usize) -> Option<(Port, Joint)> {
        let Phase::Docked(port) = self.flights[i].phase else {
            return None;
        };
        let class = self.fight.crafts[i].ship.class;
        Some((port, Joint::new(class, port.station, port.berth)))
    }

    /// Whether the port of way `n` of a place leads anywhere.
    fn passable(&self, place: Place, n: u8) -> bool {
        match place {
            Place::Ship(id) => {
                let i = self.fight.index(id);
                i.is_some_and(|i| matches!(self.flights[i].phase, Phase::Docked(_)))
            }
            Place::Station(station) => self.docked_at(Port { station, berth: n }).is_some(),
        }
    }

    /// Player `i` gets up from the helm.
    pub fn get_up(&mut self, i: usize) {
        let id = self.fight.crafts[i].id;
        let helm = ship(self.fight.crafts[i].ship.class).helm;
        let lost = matches!(self.flights[i].phase, Phase::Lost(_));
        if let Some(helm) = helm.filter(|_| self.flights[i].person.seated && !lost) {
            self.flights[i].person = Person {
                r: helm.beside,
                seated: false,
                ..Person::at_helm(id)
            };
        }
    }

    /// Whether player `i` stands beside the helm of their own ship.
    #[must_use]
    pub fn can_sit(&self, i: usize) -> bool {
        let me = &self.flights[i].person;
        let craft = &self.fight.crafts[i];
        let near = |at: Vec3| (at - me.r).norm() < SEAT_REACH;
        !me.seated
            && me.lift.is_none()
            && me.place == Place::Ship(craft.id)
            && ship(craft.ship.class).helm.is_some_and(|h| near(h.at))
    }

    /// Player `i` takes the helm, if they stand beside it.
    pub fn sit_down(&mut self, i: usize) {
        if self.can_sit(i) {
            self.to_helm(i);
        }
    }

    /// Player `i` is at the helm of their own ship, wherever they were.
    pub fn to_helm(&mut self, i: usize) {
        self.flights[i].person = Person::at_helm(self.fight.crafts[i].id);
    }

    /// Everybody on board of ship `id` is back at their own helm.
    pub(crate) fn clear_out(&mut self, id: u32) {
        for i in 0..self.flights.len() {
            if self.flights[i].person.place == Place::Ship(id) {
                self.to_helm(i);
            }
        }
    }

    /// The lift under player `i` starts, if there is one with a stop that way.
    pub fn ride(&mut self, i: usize, up: bool) {
        let me = self.flights[i].person;
        if me.seated || me.lift.is_some() {
            return;
        }
        let stop = self.plan(me.place).and_then(|p| p.stop(me.r, up));
        self.flights[i].person.lift = stop;
    }

    /// One step on foot for player `i`; without `walk` they go on as before.
    pub(crate) fn tread(&mut self, i: usize, walk: Option<&Walk>) {
        let mut me = self.flights[i].person;
        let own = self.fight.crafts[i].id;
        if let Place::Ship(id) = me.place
            && id != own
        {
            let there = self.fight.index(id);
            let lost = |k: usize| matches!(self.flights[k].phase, Phase::Lost(_));
            if there.is_none_or(lost) {
                self.to_helm(i);
                return;
            }
        }
        let Some(plan) = self.plan(me.place).filter(|_| !me.seated) else {
            return;
        };
        if let Some(w) = walk {
            me.heading = wrapped(w.facing + me.turned);
        }
        if let Some(stop) = me.lift {
            let way = LIFT * STEP.0;
            let left = stop - me.r.y;
            me.v = Vec3::ZERO;
            if left.abs() <= way {
                me.r.y = stop;
                me.lift = None;
            } else {
                me.r.y += way.copysign(left);
            }
            self.flights[i].person = me;
            return;
        }
        if let Some(w) = walk {
            let ahead = spoke(me.heading);
            let right = Vec3::new(-ahead.z, 0.0, ahead.x);
            let wish = ahead * w.ahead + right * w.aside;
            let wish = wish / wish.norm().max(1.0) * RUN;
            me.v = me.v + (wish - me.v) * (GRIP * STEP.0);
        }
        let to = me.r + me.v * STEP.0;
        let place = me.place;
        let got = plan.stand(to, |n| self.passable(place, n));
        if (got - to).norm() > 1e-6 {
            // Along a wall only what is left of the motion counts.
            let real = Vec3::new(got.x - me.r.x, 0.0, got.z - me.r.z) / STEP.0;
            me.v = real / (real.norm() / RUN).max(1.0);
        }
        me.r = got;
        let (n, near) = plan.fold(me.r);
        if near.x > plan.port {
            self.pass(&mut me, n);
        }
        self.flights[i].person = me;
    }

    /// Over the sill of a port.
    fn pass(&self, me: &mut Person, n: u8) {
        match me.place {
            Place::Ship(id) => {
                let joint = self.fight.index(id).and_then(|k| self.joint(k));
                if let Some((port, j)) = joint {
                    me.cross(Place::Station(port.station), j.out(me.r), j.angle);
                }
            }
            Place::Station(station) => {
                let port = Port { station, berth: n };
                if let Some(k) = self.docked_at(port)
                    && let Some((_, j)) = self.joint(k)
                {
                    let id = self.fight.crafts[k].id;
                    me.cross(Place::Ship(id), j.back(me.r), -j.angle);
                }
            }
        }
    }

    /// The places one can walk to from where player `i` is, the own one first.
    #[must_use]
    pub fn neighbours_of(&self, i: usize) -> Vec<Neighbour> {
        let place = self.flights[i].person.place;
        let mut all = vec![Neighbour {
            place,
            angle: 0.0,
            at: Vec3::ZERO,
        }];
        // Everything by way of the hall
        let (hall, back) = match place {
            Place::Station(s) => (s, None),
            Place::Ship(id) => {
                let joint = self.fight.index(id).and_then(|k| self.joint(k));
                let Some((port, j)) = joint else {
                    return all;
                };
                all.push(Neighbour {
                    place: Place::Station(port.station),
                    angle: -j.angle,
                    at: j.back(Vec3::ZERO),
                });
                (port.station, Some(j))
            }
        };
        for k in 0..self.flights.len() {
            let there = Place::Ship(self.fight.crafts[k].id);
            let Some((port, j)) = self.joint(k).filter(|_| there != place) else {
                continue;
            };
            if port.station != hall {
                continue;
            }
            let at = j.out(Vec3::ZERO);
            all.push(Neighbour {
                place: there,
                angle: j.angle - back.map_or(0.0, |b| b.angle),
                at: back.map_or(at, |b| b.back(at)),
            });
        }
        all
    }

    /// Where player `i` is: whoever sits is at the helm.
    #[must_use]
    pub fn whereabouts(&self, i: usize) -> Person {
        let me = self.flights[i].person;
        let helm = ship(self.fight.crafts[i].ship.class).helm;
        let r = helm.filter(|_| me.seated).map_or(me.r, |h| h.at);
        Person { r, ..me }
    }

    /// Everybody else whom player `i` could meet from where they are.
    #[must_use]
    pub fn people_near(&self, i: usize) -> Vec<Someone> {
        let me = self.whereabouts(i);
        let mut all = Vec::new();
        for n in self.neighbours_of(i) {
            let see = |who, r: Vec3, v: Vec3, heading, seated| Someone {
                who,
                r: turned(r, n.angle) + n.at,
                v: turned(v, n.angle),
                heading: wrapped(heading + n.angle),
                seated,
            };
            if let Place::Station(s) = n.place {
                let everybody = locals(s, self.time.0);
                all.extend(everybody.iter().map(|l| {
                    let v = spoke(l.heading) * l.pace;
                    see(Err(l.number), l.r, v, l.heading, false)
                }));
            }
            for k in (0..self.flights.len()).filter(|&k| k != i) {
                let p = self.whereabouts(k);
                let lost = matches!(self.flights[k].phase, Phase::Lost(_));
                if p.place == n.place && !lost {
                    let id = self.fight.crafts[k].id;
                    all.push(see(Ok(id), p.r, p.v, p.heading, p.seated));
                }
            }
        }
        all.retain(|x| (x.r - me.r).norm() < SIGHT);
        all
    }

    /// Where the axes of a place are now: its origin and their attitude.
    #[must_use]
    pub fn axes_of(&self, place: Place) -> Option<(Vec3, Attitude)> {
        match place {
            Place::Ship(id) => {
                let ship = &self.fight.crafts[self.fight.index(id)?].ship;
                Some((ship.r, ship.attitude))
            }
            Place::Station(s) => {
                let (at, angle) = s.hall();
                let turn = Attitude::about(Vec3::new(0.0, 1.0, 0.0), angle);
                Some((
                    self.by_wheel(at, Vec3::ZERO).0,
                    self.station_attitude().times(turn),
                ))
            }
        }
    }
}
