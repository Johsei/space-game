//! A universe over the line: whoever comes back finds the ship as it was left (AP-35).

use net::book::{MEMBERS, Member, identity};
use net::client::Client;
use net::host::Host;
use net::ledger;
use net::message::{Absent, Refusal};
use sim::arena::{Mode, Order, Setup};
use sim::class::Class;
use sim::combat::{DECOYS, magazine, tubes};
use sim::constants::{G0, GM_EARTH};
use sim::helm::{Steering, TANK};
use sim::passage::Pace;
use sim::person::{Person, Place, Walk};
use sim::pilot::{Attitude, Port, Station};
use sim::scenery::Thing;
use sim::sortie::{Input, Phase, Start, State};
use sim::trade::account::{OPENING, Reason};
use sim::trade::jobs::{Job, Leg, Load, board};
use sim::trade::supply::Ware;
use sim::trade::{Business, Deal};
use sim::universe::{Record, Whereabouts, axes};
use sim::wear::{Mark, Scar};
use sim::{Et, Kilograms, Seconds, Vec3};

/// 24 December 2026, some time of the day.
const DATE: f64 = 851_428_000.0;
const HOUR: f64 = 3600.0;

/// The server as the players know it: a host as long as somebody is there, and what is kept.
struct Server {
    host: Option<Host>,
    /// In the order of joining, as text.
    kept: Vec<(String, String)>,
    /// How often something was kept.
    writes: usize,
    date: f64,
    players: Vec<(Client, u32)>,
    lines: u32,
}

impl Server {
    fn new() -> Self {
        Self {
            host: None,
            kept: Vec::new(),
            writes: 0,
            date: DATE,
            players: Vec::new(),
            lines: 0,
        }
    }

    /// Somebody comes for the first time; the answer is their number here.
    fn join(&mut self, name: &str, class: Class, found: bool) -> usize {
        let c = Client::universe(&format!("secret-{name}"), name, class, found);
        self.players.push((c, 0));
        self.connect(self.players.len() - 1);
        self.players.len() - 1
    }

    fn connect(&mut self, i: usize) {
        let members = || self.kept.iter().map(|k| Member::decode(&k.1).unwrap());
        self.host
            .get_or_insert_with(|| Host::universe(1, Et(self.date), members().collect()));
        self.lines += 1;
        self.players[i].1 = self.lines;
        self.players[i].0.connected();
        self.run(0.3);
    }

    fn cut(&mut self, i: usize) {
        let line = std::mem::take(&mut self.players[i].1);
        self.host.as_mut().unwrap().hang_up(line);
        self.keep();
        if self.host().idle() {
            self.host = None;
        }
    }

    fn keep(&mut self) {
        for m in self.host.as_mut().unwrap().saves() {
            self.writes += 1;
            let text = m.encode();
            match self.kept.iter_mut().find(|k| k.0 == m.id) {
                Some(k) => k.1 = text,
                None => self.kept.push((m.id, text)),
            }
        }
    }

    /// Time goes on, with somebody there or not; nobody touches the sticks.
    fn run(&mut self, seconds: f64) {
        self.fly(seconds, |_| quiet());
    }

    fn fly(&mut self, seconds: f64, input: impl Fn(usize) -> Input) {
        self.go_on(seconds, |i| Some(input(i)));
    }

    /// The same, but whoever has no input leaves the sticks to the ship's computer.
    fn go_on(&mut self, seconds: f64, input: impl Fn(usize) -> Option<Input>) {
        if self.host.is_none() {
            self.date += seconds;
            return;
        }
        for _ in 0..(seconds * 20.0).round() as usize {
            self.date += 0.05;
            let host = self.host.as_mut().unwrap();
            for (i, (c, line)) in self.players.iter_mut().enumerate() {
                match input(i) {
                    Some(x) => c.advance(Seconds(0.05), &x),
                    None => c.rest(Seconds(0.05)),
                }
                for x in c.letters() {
                    if *line != 0 {
                        assert!(host.receive(*line, &x));
                    }
                }
            }
            host.tick();
            for l in host.letters() {
                if let Some(p) = self.players.iter_mut().find(|p| p.1 == l.line) {
                    assert!(p.0.receive(&l.bytes));
                    if l.last {
                        p.1 = 0;
                    }
                }
            }
            self.keep();
        }
    }

    fn host(&self) -> &Host {
        self.host.as_ref().unwrap()
    }

    /// The world as this player has it.
    fn sees(&self, i: usize) -> &State {
        self.players[i].0.world().expect("in the universe")
    }

    /// The own ship as this player has it.
    fn ship(&self, i: usize) -> Record {
        let s = self.sees(i);
        s.record(s.fight.index(s.own).unwrap()).unwrap()
    }

    fn refused(&self, i: usize) -> Option<Refusal> {
        self.players[i].0.refused()
    }

    fn away(&self, i: usize) -> &[Absent] {
        &self.players[i].0.roster().away
    }

    /// Money and jobs as this player knows them.
    fn business(&self, i: usize) -> &Business {
        self.players[i].0.business().expect("told")
    }

    fn deal(&mut self, i: usize, deal: Deal) {
        self.players[i].0.deal(deal);
        self.run(0.2);
    }

    /// Waits until the station of this player's ship offers a job like this, and takes it.
    fn take(&mut self, i: usize, at: Station, like: impl Fn(&Job) -> bool) -> Job {
        loop {
            let w = &self.host().arena().world;
            let now = w.date + w.time;
            if let Some(job) = board(at, now).into_iter().find(&like) {
                self.deal(i, Deal::Take(job.id));
                return job;
            }
            self.host.as_mut().unwrap().arena_mut().world.time.0 += HOUR;
            self.date += HOUR;
        }
    }

    fn kept(&self, name: &str) -> Member {
        let id = identity(&format!("secret-{name}"));
        let text = &self.kept.iter().find(|k| k.0 == id).expect("kept").1;
        Member::decode(text).unwrap()
    }

    /// Puts the ship of a player somewhere, worn.
    fn put(&mut self, i: usize, r: Vec3, v: Vec3) {
        let id = self.players[i].0.id().unwrap();
        let world = &mut self.host.as_mut().unwrap().arena_mut().world;
        let k = world.fight.index(id).unwrap();
        let old = world.record(k).unwrap();
        world.resume(
            k,
            &Record {
                fuel: Kilograms(TANK.0 * 0.4),
                hull: 0.7,
                tubes: 3,
                stock: 0,
                decoys: 5,
                place: Whereabouts::Free {
                    body: sim::body::Body::Earth,
                    r,
                    v,
                    attitude: Attitude::about(Vec3::new(0.6, 0.0, 0.8), 1.1),
                    goal: Station::Highwatch,
                },
                ..old
            },
        );
        self.run(0.3);
    }
}

/// All engines and jets off. An empty input would fly on at cruising speed, the wings level.
fn quiet() -> Input {
    let mut x = Input::default();
    x.rules.steering = Steering::Direct;
    x.rules.manual_roll = true;
    x
}

fn docked(r: &Record) -> Port {
    match r.place {
        Whereabouts::Docked(port) => port,
        _ => panic!("under way"),
    }
}

fn free(r: &Record) -> (Vec3, Vec3) {
    match r.place {
        Whereabouts::Free { r, v, .. } => (r, v),
        ref other => panic!("{other:?}"),
    }
}

/// Everything about a ship but where it is.
fn state(r: &Record) -> (Class, f64, f64, u32, u32, u32) {
    (r.class, r.fuel.0, r.hull, r.tubes, r.decoys, r.lost)
}

const WORN: (f64, u32, u32) = (0.7, 3, 5);

#[test]
fn a_wrong_code_finds_nothing_and_a_right_one_a_new_ship() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Heron, false);
    assert_eq!(s.refused(a), Some(Refusal::Unknown));
    assert!(s.kept.is_empty(), "a mistyped code leaves nothing behind");
    assert!(s.host().idle());
    let a = s.join("Ada", Class::Heron, true);
    assert_eq!(s.refused(a), None);
    let ship = s.ship(a);
    assert_eq!(docked(&ship).station, Station::Carillon);
    assert_eq!(state(&ship), (Class::Heron, TANK.0, 1.0, 8, DECOYS, 0));
    assert_eq!(ship.stock, magazine(Class::Heron));
    // Now it is there for everybody who has the code.
    let b = s.join("Ben", Class::Kestrel, false);
    assert_eq!(s.refused(b), None);
    assert_ne!(docked(&s.ship(a)), docked(&s.ship(b)));
    assert_eq!(s.kept.len(), 2);
    assert_eq!(s.kept("Ada").name, "Ada");
    // Nobody can read the secrets where things are kept.
    assert!(s.kept.iter().all(|k| !k.1.contains("secret")));
}

#[test]
fn a_ship_is_found_just_as_it_was_left() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Heron, true);
    s.put(a, Vec3::new(30e3, 5e3, -2e3), Vec3::new(3.0, -1.0, 2.0));
    let left = s.ship(a);
    s.cut(a);
    assert!(s.host.is_none());
    s.run(90.0);
    // On another phone that knows only the secret: it does not even know the kind of ship.
    s.players[a].0 = Client::universe("secret-Ada", "Ada", Class::Kestrel, false);
    s.connect(a);
    let found = s.ship(a);
    assert_eq!(found.class, Class::Heron);
    assert_eq!((found.hull, found.tubes, found.decoys), WORN);
    // Until the player is at the sticks again the jets hold the ship upright; that costs a little.
    let burnt = left.fuel.0 - found.fuel.0;
    assert!((0.0..200.0).contains(&burnt), "{burnt} kg");
    // It has gone on for the moments around the break, no more.
    let (d, dv) = (
        free(&found).0 - free(&left).0,
        free(&found).1 - free(&left).1,
    );
    assert!(d.norm() < 4.0, "{}", d.norm());
    assert!(dv.norm() < 0.1);

    // At a port nothing changes in a year.
    s.players[a].0.order(Order::Travel(Station::Carillon));
    s.run(1.0);
    let left = s.ship(a);
    assert_eq!(state(&left), state(&found), "coming home mends nothing");
    s.cut(a);
    s.run(365.0 * 24.0 * HOUR);
    s.connect(a);
    let found = s.ship(a);
    assert_eq!(state(&found), state(&left));
    assert_eq!(found.place, left.place);
    assert!((found.at.0 - s.date).abs() < 1.0, "it is a year later");
}

/// Place and velocity after `time` around the Earth as a point, step by step (Runge-Kutta 4).
fn fall(mut r: Vec3, mut v: Vec3, time: f64) -> (Vec3, Vec3) {
    let g = |r: Vec3| r * (-GM_EARTH / (r.dot(r) * r.norm()));
    let n = (time / 0.5).ceil();
    let h = time / n;
    for _ in 0..n as usize {
        let (k1, l1) = (v, g(r));
        let (k2, l2) = (v + l1 * (h / 2.0), g(r + k1 * (h / 2.0)));
        let (k3, l3) = (v + l2 * (h / 2.0), g(r + k2 * (h / 2.0)));
        let (k4, l4) = (v + l3 * h, g(r + k3 * h));
        r = r + (k1 + k2 * 2.0 + k3 * 2.0 + k4) * (h / 6.0);
        v = v + (l1 + l2 * 2.0 + l3 * 2.0 + l4) * (h / 6.0);
    }
    (r, v)
}

/// Place and velocity of a player's ship among the stars, and when.
fn among_stars(s: &Server, i: usize) -> (Vec3, Vec3, f64) {
    let w = s.sees(i);
    let ship = &w.fight.crafts[w.fight.index(w.own).unwrap()].ship;
    let turn = axes(w.universe.unwrap());
    let at = w.universe.unwrap() + w.time;
    (turn.apply(ship.r), turn.apply(ship.v), at.0)
}

#[test]
fn an_orbit_goes_on_whether_somebody_is_there_or_not() {
    for company in [false, true] {
        let mut s = Server::new();
        let a = s.join("Ada", Class::Albatross, true);
        let b = company.then(|| s.join("Ben", Class::Kestrel, false));
        s.put(
            a,
            Vec3::new(-80e3, 90e3, 20e3),
            Vec3::new(30.0, 25.0, -40.0),
        );
        let (r, v, left) = among_stars(&s, a);
        s.cut(a);
        // With company the computer flies on for two minutes, and then the book takes over.
        s.run(if company { 400.0 } else { 5.3 * HOUR });
        if let Some(b) = b {
            assert_eq!(s.away(b).len(), 1);
            assert_eq!(s.away(b)[0].port, None, "on its way");
        }
        s.connect(a);
        let (there, fast, back) = among_stars(&s, a);
        let (r, v) = fall(r, v, back - left);
        // The simulation takes steps of 1/60 s; that much it may be off.
        assert!(
            (there - r).norm() < 60.0,
            "{company}: {}",
            (there - r).norm()
        );
        assert!((fast - v).norm() < 0.3, "{company}: {}", (fast - v).norm());
        assert_eq!(s.ship(a).hull, 0.7);
    }
}

#[test]
fn the_others_see_a_ship_come_in_and_lie_where_its_player_finds_it() {
    let mut s = Server::new();
    let b = s.join("Ben", Class::Kestrel, true);
    let a = s.join("Ada", Class::Heron, false);
    // Close to Carillon, on the way there.
    let near = Station::Carillon.centre() + Vec3::new(-1_500.0, 300.0, 200.0);
    s.put(a, near, Vec3::ZERO);
    s.players[a].0.order(Order::AimFor(Station::Carillon));
    s.run(1.0);
    let id = |name: &str| identity(&format!("secret-{name}"));
    assert_eq!(s.host().present(), [id("Ben"), id("Ada")]);
    s.cut(a);
    assert_eq!(s.host().present(), [id("Ben")]);
    assert!(s.away(b).is_empty(), "the ship's computer is still flying");
    let id = s.players[a].0.id().unwrap();
    let place = |s: &Server| {
        let w = s.sees(b);
        w.fight.index(id).map(|i| w.local(i).r)
    };
    let mut last = Vec3::ZERO;
    for _ in 0..1400 {
        s.run(0.5);
        let Some(r) = place(&s) else {
            break;
        };
        assert!((r - last).norm() < 40.0 || last == Vec3::ZERO, "no jumps");
        last = r;
    }
    assert_eq!(place(&s), None);
    // Now the ship lies there without anybody, just where it was seen last.
    let there: Vec<_> = s.sees(b).parked.iter().map(|p| (p.class, p.port)).collect();
    let port = there[0].1;
    assert_eq!(there, [(Class::Heron, port)]);
    assert_eq!(port.station, Station::Carillon);
    let berth = sim::pilot::State::docked(Class::Heron, port).r;
    assert!((last - berth).norm() < 0.5, "{}", (last - berth).norm());
    let entry = s.away(b);
    assert_eq!(entry.len(), 1);
    assert_eq!(
        (entry[0].name.as_str(), entry[0].class, entry[0].port),
        ("Ada", Class::Heron, Some(port))
    );
    let gone = s.date - entry[0].seen.0;
    assert!((120.0..700.0).contains(&gone), "{gone}");
    // Also if everybody has been away in between.
    s.cut(b);
    s.run(9.0 * HOUR);
    s.connect(b);
    let there: Vec<_> = s.sees(b).parked.iter().map(|p| (p.class, p.port)).collect();
    assert_eq!(there, [(Class::Heron, port)]);
    s.connect(a);
    assert_eq!(docked(&s.ship(a)), port);
    assert!(s.sees(b).parked.is_empty(), "each ship is there only once");
    assert!(s.away(b).is_empty());
}

#[test]
fn a_ship_left_near_a_station_alone_is_docked_later() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Heron, true);
    s.put(
        a,
        Station::Highwatch.centre() + Vec3::new(4e3, 0.0, 1e3),
        Vec3::ZERO,
    );
    s.cut(a);
    s.run(10.0 * 60.0);
    s.connect(a);
    let ship = s.ship(a);
    assert_eq!(docked(&ship), Port::HIGHWATCH);
    assert_eq!((ship.hull, ship.tubes, ship.decoys), WORN);
    // And where it would have fallen into the air it is safe at home.
    s.put(a, Vec3::new(60e3, -20e3, 0.0), Vec3::new(-400.0, 0.0, 0.0));
    s.cut(a);
    s.run(10.0 * 60.0);
    s.connect(a);
    let ship = s.ship(a);
    assert_eq!(docked(&ship).station, Station::Carillon);
    assert_eq!(
        (ship.hull, ship.tubes, ship.decoys, ship.lost),
        (0.7, 3, 5, 0)
    );
}

#[test]
fn eight_fly_and_whoever_is_away_makes_room() {
    let names = ["A", "B", "C", "D", "E", "F", "G", "H"];
    let mut s = Server::new();
    let all: Vec<usize> = names
        .iter()
        .map(|n| s.join(n, Class::Kestrel, true))
        .collect();
    assert!(all.iter().all(|&i| s.refused(i).is_none()));
    let ninth = s.join("I", Class::Heron, false);
    assert_eq!(s.refused(ninth), Some(Refusal::Full));
    assert_eq!(s.kept.len(), 8, "somebody who never got in has no ship");
    s.put(all[3], Vec3::new(40e3, 9e3, 0.0), Vec3::new(2.0, 1.0, 0.0));
    s.cut(all[3]);
    s.run(10.0);
    s.cut(all[5]);
    s.run(10.0);
    s.connect(ninth);
    assert_eq!(s.refused(ninth), None);
    let here: Vec<_> = s.players[ninth]
        .0
        .roster()
        .entries
        .iter()
        .map(|e| e.name.clone())
        .collect();
    assert!(!here.contains(&"D".to_owned()), "the first to leave");
    assert!(
        here.contains(&"F".to_owned()),
        "the other one still has some time"
    );
    let away: Vec<_> = s.away(ninth).iter().map(|x| x.name.clone()).collect();
    assert_eq!(away, ["D"]);
    // Nothing is lost.
    s.connect(all[3]);
    assert_eq!(s.refused(all[3]), None, "F has to go now");
    assert_eq!(s.ship(all[3]).hull, 0.7);
    s.connect(all[5]);
    assert_eq!(s.refused(all[5]), Some(Refusal::Full));
}

#[test]
fn no_more_than_a_hundred_belong_to_a_universe() {
    let mut s = Server::new();
    for i in 0..MEMBERS {
        let m = Member {
            id: identity(&format!("secret-{i}")),
            name: format!("Pilot {i}"),
            seen: Et(DATE - 1e4 * i as f64),
            scars: Vec::new(),
            business: Business::new(Et(DATE)),
            ship: Record::new(Class::ALL[i % 3], Et(DATE - 1e4 * i as f64)),
        };
        s.kept.push((m.id.clone(), m.encode()));
    }
    let new = s.join("New", Class::Heron, true);
    assert_eq!(s.refused(new), Some(Refusal::Full));
    let old = s.join("40", Class::Heron, false);
    assert_eq!(s.refused(old), None);
    assert_eq!(
        s.ship(old).class,
        Class::ALL[40 % 3],
        "the ship has not changed"
    );
    assert_eq!(s.away(old).len(), MEMBERS - 1);
    assert_eq!(
        s.away(old)[0].name,
        "Pilot 0",
        "the last to leave comes first"
    );
    // The new name goes round.
    assert_eq!(s.kept("40").name, "40");
}

#[test]
fn little_is_written() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let new = s.writes;
    assert!((1..=2).contains(&new), "{new}");
    s.run(300.0);
    assert_eq!(s.writes, new, "nothing happens at the port");
    s.players[a].0.order(Order::Undock);
    s.run(1.0);
    assert_eq!(s.writes, new + 1, "a new place at once");
    s.put(a, Vec3::new(50e3, 9e3, 0.0), Vec3::ZERO);
    s.fly(60.0, |_| {
        let mut x = quiet();
        x.controls.throttle = 0.3;
        x
    });
    let flying = s.writes - new - 1;
    assert!((3..=5).contains(&flying), "{flying} times a minute");
    // The last moment is what counts.
    let id = s.players[a].0.id().unwrap();
    let left = s.host().arena().record(id).unwrap();
    s.cut(a);
    let kept = s.kept("Ada");
    assert_eq!(s.writes, new + flying + 2);
    assert_eq!(state(&kept.ship), state(&left));
    assert_eq!(free(&kept.ship), free(&left));
    assert!((kept.seen.0 - s.date).abs() < 0.2);
}

#[test]
fn testing_is_easy_and_nobody_harms_anybody() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let b = s.join("Ben", Class::Kestrel, false);
    s.put(a, Vec3::new(50e3, 9e3, 0.0), Vec3::ZERO);
    s.players[a].0.order(Order::Refit);
    s.run(0.5);
    // Both the player and the host know it.
    let full = |r: &Record| (r.fuel.0 > TANK.0 * 0.999, r.hull, r.tubes, r.decoys);
    assert_eq!(full(&s.ship(a)), (true, 1.0, 6, DECOYS));
    s.run(20.0);
    assert_eq!(full(&s.kept("Ada").ship), (true, 1.0, 6, DECOYS));
    s.players[a].0.order(Order::Travel(Station::Carillon));
    s.run(0.5);
    assert_eq!(docked(&s.ship(a)).station, Station::Carillon);
    assert_ne!(docked(&s.ship(a)), docked(&s.ship(b)));
    // Another kind of ship at Carillon, for good.
    s.players[a].0.order(Order::Board(Class::Albatross));
    s.run(0.5);
    s.cut(a);
    s.run(1.0);
    s.connect(a);
    assert_eq!(s.ship(a).class, Class::Albatross);
    // Side by side, guns at the ready.
    s.put(a, Vec3::new(50e3, 9e3, 0.0), Vec3::ZERO);
    s.put(b, Vec3::new(50e3, 9e3, 60.0), Vec3::ZERO);
    let target = s.players[b].0.id().unwrap();
    s.players[a].0.order(Order::Launch(target));
    s.fly(20.0, |_| {
        let mut x = quiet();
        x.controls.fire = true;
        x.orders.defence = true;
        x
    });
    let f = &s.host().arena().world.fight;
    assert!(f.missiles.is_empty() && f.rounds.is_empty());
    assert_eq!((s.ship(a).hull, s.ship(b).hull), (0.7, 0.7));
    assert_eq!((s.ship(a).tubes, s.ship(b).tubes), (3, 3));
}

#[test]
fn who_wants_to_can_fight_and_nobody_else() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let b = s.join("Ben", Class::Kestrel, false);
    s.put(a, Vec3::new(50e3, 9e3, 0.0), Vec3::ZERO);
    s.put(b, Vec3::new(50e3, 9e3, 900.0), Vec3::ZERO);
    let [ada, ben] = [a, b].map(|i| s.players[i].0.id().unwrap());
    let at_ben = |i: usize| {
        let mut x = quiet();
        if i == 0 {
            x.controls.target = ben;
        }
        x
    };
    // Only one of them wants to: nothing happens.
    s.players[a].0.order(Order::Arm(true));
    s.fly(1.0, at_ben);
    s.players[a].0.order(Order::Launch(ben));
    s.fly(1.0, at_ben);
    assert!(s.host().arena().world.fight.missiles.is_empty());
    // Both do: what is chosen can be fired at, and the other one knows of it.
    s.players[b].0.order(Order::Arm(true));
    s.fly(1.0, at_ben);
    s.players[a].0.order(Order::Launch(ben));
    s.fly(0.6, at_ben);
    let w = s.players[b].0.world().unwrap();
    let me = w.fight.index(ben).unwrap();
    assert_eq!(w.fight.missiles.len(), 1);
    assert!(w.fight.hunts(me, &w.fight.missiles[0]) && w.fight.threatened(me));
    // Nobody gets out of it in the last moment.
    for i in [a, b] {
        s.players[i].0.order(Order::Arm(false));
    }
    s.fly(0.5, at_ben);
    let armed = |s: &Server, id: u32| {
        let f = &s.host().arena().world.fight;
        f.crafts[f.index(id).unwrap()].armed
    };
    assert!(armed(&s, ada) && armed(&s, ben));
    s.fly(30.0, at_ben);
    s.players[a].0.order(Order::Arm(false));
    s.fly(0.5, at_ben);
    assert!(!armed(&s, ada));
    // Whoever is not there does not fight.
    if armed(&s, ben) {
        s.cut(b);
        s.fly(5.0, at_ben);
        let f = &s.host().arena().world.fight;
        assert!(f.index(ben).is_none_or(|i| f.crafts[i].shelter));
    }
}

#[test]
fn a_room_is_no_universe_and_a_universe_has_no_captain() {
    let universe = Setup {
        mode: Mode::Universe,
        ..Setup::default()
    };
    let mut host = Host::new(1);
    let mut c = Client::new("secret-Ada", "Ada", Class::Heron, universe);
    c.connected();
    for (n, order) in [
        None,
        Some(Order::Travel(Station::Carillon)),
        Some(Order::Refit),
    ]
    .into_iter()
    .enumerate()
    {
        if let Some(order) = order {
            c.order(order);
        }
        c.restart(universe);
        for _ in 0..20 {
            c.advance(Seconds(0.05), &Input::default());
            for x in c.letters() {
                assert!(host.receive(1, &x));
            }
            host.tick();
            for l in host.letters() {
                assert!(c.receive(&l.bytes));
            }
        }
        assert_eq!(host.arena().setup.mode, Mode::Everyone, "{n}");
        assert!(host.arena().world.universe.is_none());
    }
    assert!(host.saves().is_empty());

    let mut s = Server::new();
    let a = s.join("Ada", Class::Heron, true);
    s.put(a, Vec3::new(50e3, 9e3, 0.0), Vec3::ZERO);
    assert_eq!(s.players[a].0.roster().captain, 0);
    s.players[a].0.restart(Setup::default());
    s.run(1.0);
    assert_eq!(s.host().arena().setup.mode, Mode::Universe);
    assert_eq!(s.ship(a).hull, 0.7);
}

/// The player's ship is right to the last bit in a universe too, also after orders that only
/// exist there: nothing jumps in the picture.
#[test]
fn the_picture_of_the_own_ship_needs_no_correction() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Heron, true);
    s.join("Ben", Class::Kestrel, false);
    let orders = [
        Order::Undock,
        Order::Refit,
        Order::AimFor(Station::Longshore),
        Order::Travel(Station::Carillon),
        Order::Board(Class::Albatross),
        Order::Undock,
    ];
    let mut compared = 0;
    for order in orders {
        s.players[a].0.order(order);
        for n in 0..60 {
            s.fly(0.05, |i| {
                let mut x = Input::default();
                x.controls.forward = -0.7;
                x.controls.yaw = if n % 20 < 10 { 0.4 } else { -0.4 } * i as f64;
                x
            });
            let c = &s.players[a].0;
            // Nothing is on its way at this moment: both know the same.
            let (here, seen) = (c.world().unwrap(), &c.seen().unwrap().world);
            if c.ahead().0 > 0.0 {
                continue;
            }
            let there = &s.host().arena().world;
            let [i, j, k] = [here, there, seen].map(|w| w.fight.index(here.own).unwrap());
            assert_eq!(
                here.fight.crafts[i].ship, there.fight.crafts[j].ship,
                "{order:?}"
            );
            assert_eq!(here.flights[i].phase, there.flights[j].phase);
            assert_eq!(here.fight.crafts[i].ship, seen.fight.crafts[k].ship);
            compared += 1;
        }
    }
    println!("{compared} times");
}

/// Whoever asks from outside gets everybody as they are at this moment, and nothing is written
/// because of it.
#[test]
fn from_outside_everything_is_as_it_is_right_now() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Heron, true);
    let b = s.join("Ben", Class::Albatross, false);
    let (r, v) = (
        Vec3::new(2_000.0, 1_500.0, -900.0),
        Vec3::new(3.0, 1.0, -2.0),
    );
    s.put(a, r, v);
    s.cut(b);
    s.run(6.0);
    let writes = s.writes;
    let now = s.host().members();
    let names: Vec<_> = now.iter().map(|m| m.name.as_str()).collect();
    assert_eq!(names, ["Ada", "Ben"]);
    let ((here, _), (there, _)) = (free(&now[0].ship), free(&s.ship(a)));
    // Six seconds later it is twenty metres farther; the player's picture is a little ahead.
    assert!((here - r).norm() > 15.0, "{here:?}");
    assert!((here - there).norm() < 2.0, "{here:?} {there:?}");
    assert_eq!(
        (now[0].ship.class, now[1].ship.class),
        (Class::Heron, Class::Albatross)
    );
    assert_eq!(docked(&now[1].ship).station, Station::Carillon);
    // Whoever leaves takes along what the others are going to see.
    let own = s.players[a].0.member().unwrap();
    assert_eq!((&own.id, &own.name), (&now[0].id, &now[0].name));
    assert_eq!(state(&own.ship), state(&now[0].ship));
    assert!((free(&own.ship).0 - there).norm() < 1e-9);
    s.keep();
    assert_eq!(s.writes, writes);
    assert!(Host::new(1).members().is_empty());
}

/// Back on board, but still outside the bridge: until the player takes the sticks the ship goes
/// on as without them. Here that means it docks, and the picture is right all the while.
#[test]
fn before_the_player_takes_the_sticks_the_computer_goes_on() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    s.join("Ben", Class::Heron, false);
    let port = Port::first(Station::Highwatch);
    s.put(
        a,
        port.place() + port.axis() * 600.0,
        Vec3::new(0.0, 0.4, 0.0),
    );
    s.cut(a);
    s.run(1.0);
    s.connect(a);
    let mut farthest = 0.0_f64;
    for _ in 0..240 * 20 {
        s.go_on(0.05, |i| (i != a).then(quiet));
        let c = &s.players[a].0;
        let (here, there) = (c.world().unwrap(), &s.host().arena().world);
        let ship = |w: &State| w.fight.crafts[w.fight.index(here.own).unwrap()].ship;
        // The picture is ahead by the steps on their way, at most 0.3 s at walking pace here.
        let speed = (ship(there).v - there.station(Station::Highwatch).1).norm();
        let gap = (ship(here).r - origin(here)) - (ship(there).r - origin(there));
        farthest = farthest.max(gap.norm() - 0.3 * speed);
        if docked_at(there, here.own) == Some(port) {
            break;
        }
    }
    assert!(farthest < 0.5, "{farthest}");
    assert_eq!(docked(&s.ship(a)), port);
}

fn origin(w: &State) -> Vec3 {
    w.station(Station::Highwatch).0
}

fn docked_at(w: &State, id: u32) -> Option<Port> {
    match w.flights[w.fight.index(id)?].phase {
        Phase::Docked(port) => Some(port),
        _ => None,
    }
}

#[test]
fn what_is_kept_can_be_read_and_nonsense_does_no_harm() {
    let m = Member {
        id: identity("secret-Ada"),
        name: "Ada Ünal".into(),
        seen: Et(DATE + 0.1),
        ship: Record {
            fuel: Kilograms(1_234.567_890_123),
            hull: 1.0 / 3.0,
            tubes: 2,
            decoys: 1,
            lost: 4,
            place: Whereabouts::Free {
                body: sim::body::Body::Earth,
                r: Vec3::new(1.0 / 7.0, -2e5, 3e-9),
                v: Vec3::new(0.1, 0.2, -0.3),
                attitude: Attitude::about(Vec3::new(0.0, 0.6, 0.8), 0.7),
                goal: Station::Longshore,
            },
            ..Record::new(Class::Albatross, Et(DATE))
        },
        scars: Vec::new(),
        business: Business::new(Et(DATE)),
    };
    let text = m.encode();
    println!("{text}");
    let same = Member::decode(&text).unwrap();
    // The turn is brought to length 1 again, everything else comes back to the last bit.
    let turn = |m: &Member| match m.ship.place {
        Whereabouts::Free { attitude, .. } => attitude,
        _ => Attitude::IDENTITY,
    };
    assert!((turn(&same).v - turn(&m).v).norm() < 1e-15);
    assert_eq!(state(&same.ship), state(&m.ship));
    assert_eq!(
        (same.id, same.name, same.seen),
        (m.id.clone(), m.name.clone(), m.seen)
    );
    assert_eq!(free(&same.ship), free(&m.ship));
    let port = Port::carillon(5);
    let home = Member {
        ship: Record {
            place: Whereabouts::Docked(port),
            ..m.ship
        },
        ..m.clone()
    };
    assert_eq!(Member::decode(&home.encode()), Some(home.clone()));

    // What a later version writes in addition is skipped.
    let more = format!("cargo 3 crates\n{text}\ncredits 12\nentry 1 5 present\ntask 7");
    assert_eq!(Member::decode(&more), Member::decode(&text));
    // Without these nobody knows whose ship it is, or what.
    for key in ["id", "class", "at"] {
        let less: Vec<_> = text
            .lines()
            .filter(|l| !l.starts_with(&format!("{key} ")))
            .collect();
        assert_eq!(Member::decode(&less.join("\n")), None, "{key}");
    }
    // Everything else as on a new ship at Carillon.
    let bare = Member::decode(&format!("id x\nclass Heron\nat {DATE}")).unwrap();
    assert_eq!(bare.ship, Record::new(Class::Heron, Et(DATE)));
    for (from, to) in [
        ("fuel 1234.567890123", "fuel NaN"),
        ("fuel 1234.567890123", "fuel 1e99"),
        ("hull 0.3333333333333333", "hull -inf"),
        ("hull 0.3333333333333333", "hull 7"),
        ("missiles 2", "missiles 4000000000"),
        ("decoys 1", "decoys -1"),
        ("lost 4", "lost many"),
        ("speed 0.1 0.2 -0.3", "speed 0.1 0.2"),
        ("speed 0.1 0.2 -0.3", "speed inf 0 0"),
        ("goal Longshore", "goal Nowhere"),
    ] {
        assert!(text.contains(from), "{from}");
        let ship = Member::decode(&text.replace(from, to)).expect(to).ship;
        assert!((0.0..=TANK.0).contains(&ship.fuel.0), "{to}");
        assert!(ship.hull > 0.0 && ship.hull <= 1.0, "{to}");
        assert!(
            ship.tubes <= tubes(ship.class) && ship.decoys <= DECOYS,
            "{to}"
        );
        // A host can do something with it.
        let member = Member::decode(&text.replace(from, to)).unwrap();
        let mut host = Host::universe(1, Et(DATE + 1e6), vec![member]);
        host.tick();
    }
    for berth in [
        "docked Carillon 99",
        "docked Carillon",
        "docked Moon 1",
        "docked",
    ] {
        let lines = format!("id x\nclass Heron\nat {DATE}\n{berth}");
        assert_eq!(
            docked(&Member::decode(&lines).unwrap().ship),
            Port::carillon(0),
            "{berth}"
        );
    }
    assert_eq!(Member::decode(""), None);
    assert_eq!(Member::decode("{\"id\": 1}"), None);
}

/// Start of a room: unchanged by all this.
#[test]
fn rooms_still_start_at_the_docks() {
    let mut host = Host::new(1);
    let mut c = Client::new("secret-Ada", "Ada", Class::Heron, Setup::default());
    c.connected();
    for x in c.letters() {
        assert!(host.receive(1, &x));
    }
    let w = &mut host.arena_mut().world;
    assert!(matches!(w.flights[0].phase, Phase::Docked(p) if p.station == Station::Carillon));
    assert_eq!(w.fight.crafts[0].ship.class, Class::Heron);
    w.begin(0, Start::Harbour(0));
    host.tick();
}

/// Player `i` runs to a place on the floor.
fn run_to(s: &mut Server, i: usize, x: f64, z: f64) {
    let place = me(s, i).place;
    for _ in 0..4_000 {
        let p = me(s, i);
        let (dx, dz) = (x - p.r.x, z - p.r.z);
        let far = (dx * dx + dz * dz).sqrt();
        if far < 0.15 || p.place != place {
            return;
        }
        let walk = Walk {
            ahead: (far / 0.8).min(1.0),
            aside: 0.0,
            facing: libm::atan2(-dz, dx) - p.turned,
            ..Walk::default()
        };
        s.fly(0.05, |k| Input {
            walk: if k == i { walk } else { Walk::default() },
            ..quiet()
        });
    }
    panic!("not at {x}, {z} but at {:?}", me(s, i));
}

/// Player `i` on their own phone.
fn me(s: &Server, i: usize) -> Person {
    let w = s.sees(i);
    w.flights[w.fight.index(w.own).unwrap()].person
}

#[test]
fn a_visit_on_foot_to_the_ship_of_another_player() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let b = s.join("Ben", Class::Heron, false);
    let (ada, ben) = (s.sees(a).own, s.sees(b).own);
    let berth = |s: &Server, i| f64::from(docked(&s.ship(i)).berth) * std::f64::consts::FRAC_PI_4;
    let (from, to) = (berth(&s, a), berth(&s, b));
    s.players[a].0.order(Order::GetUp);
    s.run(2.0);
    // Down to the shaft, and up through the nose of the ship into the station
    run_to(&mut s, a, 0.0, 0.0);
    s.players[a].0.order(Order::Ride(true));
    s.run(8.0);
    assert_eq!(me(&s, a).place, Place::Station(Station::Carillon));
    // Down the own arm, round the hall outside of what stands in its middle, up the other arm
    let turns = 8;
    let most = libm::remainder(to - from, std::f64::consts::TAU);
    let mut go = |far: f64, w: f64| run_to(&mut s, a, far * libm::cos(w), -far * libm::sin(w));
    go(27.0, from);
    for n in 1..=turns {
        go(27.0, from + most * f64::from(n) / f64::from(turns));
    }
    go(180.0, to);
    assert_eq!(me(&s, a).place, Place::Ship(ben));
    run_to(&mut s, a, -1.5, 0.0);
    // Until the feet stand still: the phone is a moment ahead.
    s.run(5.0);

    // Host and phone agree, and Ben sees Ada where she is.
    let own = me(&s, a);
    let host = &s.host().arena().world;
    let there = host.flights[host.fight.index(ada).unwrap()].person;
    assert!((there.r - own.r).norm() < 1e-9);
    let seen = s.players[b].0.shown().unwrap();
    let guest = seen.flights[seen.fight.index(ada).unwrap()].person;
    assert_eq!(guest.place, Place::Ship(ben));
    assert!((guest.r - own.r).norm() < 0.02, "{guest:?} {own:?}");

    // Whoever goes home on the way is not lost, and neither is a guest.
    s.cut(b);
    s.run(200.0);
    assert!(!s.sees(a).fight.crafts.iter().any(|c| c.id == ben));
    assert!(me(&s, a).seated);
}

/// One player at the Earth, one at the Moon (AP-62): each finds the other where they really are,
/// and the ship at the Moon is kept there.
#[test]
fn a_player_at_the_moon_and_one_at_the_earth_know_of_each_other() {
    use sim::body::Body;
    let mut s = Server::new();
    let (a, b) = (
        s.join("Ada", Class::Kestrel, true),
        s.join("Bo", Class::Heron, false),
    );
    s.players[b].0.order(Order::Travel(Station::Tidewater));
    s.run(1.0);
    s.players[b].0.order(Order::Undock);
    s.run(30.0);
    for me in [a, b] {
        let w = s.sees(me).clone();
        let real = &s.host().arena().world;
        assert_eq!(w.date, real.date);
        for (i, c) in w.fight.crafts.iter().enumerate() {
            let k = real.fight.index(c.id).unwrap();
            let gap = (c.ship.r - real.fight.crafts[k].ship.r).norm();
            // A tick or two of travel at the speed of the orbit.
            assert!(gap < 1_600.0, "{me} sees {i} {gap} m off");
            assert_eq!(w.body(i), real.body(k));
            assert_eq!(w.flights[i].phase, real.flights[k].phase);
        }
        assert_eq!(w.fight.crafts.len(), 2);
    }
    let left = s.ship(b);
    assert!(matches!(
        left.place,
        Whereabouts::Free {
            body: Body::Moon,
            ..
        }
    ));
    s.cut(b);
    s.run(2.0 * HOUR);
    s.connect(b);
    let found = s.ship(b);
    // So close to a station the ship's computer brings it in.
    let docked = matches!(found.place, Whereabouts::Docked(p) if p.station == Station::Tidewater);
    assert!(docked, "{found:?}");
}

/// In the evening to the Moon, in the morning there (AP-36a): the same ship, whether its player stays on
/// board or hangs up in the middle of it, and the other one sees where it is.
#[test]
fn a_ship_leaves_for_the_moon_and_is_there_in_the_morning() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let b = s.join("Bo", Class::Heron, false);
    let w = s.sees(a);
    let now = w.date + w.time;
    let plan = w.departure(0).plan(Station::Tidewater, Pace::Gentle, now);
    let p = plan.expect("there is a way").passage;
    let times = (p.ignition, p.arrive);
    let order = Order::Depart(p.goal, times, p.acceleration.0);
    s.players[a].0.order(order);
    s.run(2.0);
    let Whereabouts::Passage(own) = s.ship(a).place else {
        panic!("under way");
    };
    // Kept at once, and it comes back from the text to the last bit.
    assert_eq!(s.kept("Ada").ship.place, Whereabouts::Passage(own));
    // Both have calculated the same way: nothing to correct, also once the engine burns.
    let wait = (p.ignition - now).0 - 5.0;
    s.date += wait;
    s.host.as_mut().unwrap().arena_mut().world.time.0 += wait;
    s.run(20.0);
    let (here, there) = (s.sees(a), &s.host().arena().world);
    let ship = |w: &State, id: u32| w.fight.crafts[w.fight.index(id).unwrap()].ship;
    let id = here.own;
    let (x, y) = (ship(here, id), ship(there, id));
    let ahead = here.time - there.time;
    assert!((x.r - y.r - x.v * ahead.0).norm() < 0.5, "{:?}", x.r - y.r);
    assert!((x.engine - 0.3 * G0).abs() < 1e-9);
    // Bo sees it speed up, too.
    assert!((ship(s.sees(b), id).r - y.r).norm() < 4_000.0);
    s.cut(a);
    // Two minutes later the seat is free; the ship is on its way in the book.
    s.run(140.0);
    assert_eq!(s.host().arena().seats.len(), 1);
    s.cut(b);
    s.run(3.0 * HOUR);
    s.connect(a);
    let half = s.ship(a);
    assert_eq!(half.place, Whereabouts::Passage(own));
    let far = half.on_map().r.norm();
    assert!((50e6..400e6).contains(&far), "{far}");
    assert!(half.fuel.0 < TANK.0 - 3e3);
    // Somebody at Carillon, hundred thousands of kilometres away, has it in the right place.
    s.connect(b);
    let (w, me) = (s.sees(b), s.ship(a).on_map().r);
    let there = ship(
        w,
        w.fight
            .crafts
            .iter()
            .map(|c| c.id)
            .find(|&i| i != w.own)
            .unwrap(),
    );
    assert!((there.r.norm() / me.norm() - 1.0).abs() < 0.01);
    s.cut(a);
    s.cut(b);
    s.run(8.0 * HOUR);
    s.connect(a);
    let morning = s.ship(a);
    assert_eq!(docked(&morning).station, Station::Tidewater);
    assert_eq!(morning.class, Class::Kestrel);
}

/// Money and jobs (AP-36b, AP-90): the host decides, the player hears of it, and it is kept at once.
#[test]
fn a_job_is_taken_at_one_station_and_paid_at_the_other() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let b = s.join("Ben", Class::Kestrel, false);
    assert_eq!(s.business(a).account.balance, OPENING);
    let near = |j: &Job| {
        matches!(j.load, Load::Freight(_, t) if t <= 10)
            && matches!(j.legs[..], [Leg::Dock(Station::Highwatch)])
    };
    let job = s.take(a, Station::Carillon, near);
    assert_eq!(s.business(a).tasks[0].job, job);
    assert_eq!(s.kept("Ada").business, *s.business(a));
    assert!(s.business(b).tasks.is_empty());
    s.players[a].0.order(Order::Travel(Station::Highwatch));
    s.run(0.5);
    let paid = s.business(a).clone();
    assert_eq!(paid.account.balance.0, OPENING.0 + job.pay.0);
    assert!(paid.tasks.is_empty());
    assert_eq!(s.kept("Ada").business, paid);
    // Whoever comes back hears of it again, also from a new server.
    s.cut(a);
    s.cut(b);
    s.run(HOUR);
    s.connect(a);
    assert_eq!(*s.business(a), paid);
}

/// Everything that can stand in it comes back from the text as it was, and others do not get it.
#[test]
fn an_account_is_kept_to_the_last_credit_and_for_its_owner_alone() {
    let mut b = Business::new(Et(DATE));
    let mut ship = Record::new(Class::Albatross, Et(DATE));
    for (n, at) in Station::ALL.into_iter().cycle().take(40).enumerate() {
        let now = Et(DATE + 2.5 * HOUR * n as f64 + 0.1);
        ship.place = Whereabouts::Docked(Port::first(at));
        ship.fuel.0 -= 3_000.0;
        ship.decoys -= 1;
        b.docked(at, now);
        b.deal(Deal::Buy(Ware::ALL[n % 4]), &mut ship, now);
        for job in board(at, now) {
            b.deal(Deal::Take(job.id), &mut ship, now);
        }
        b.to_pass().collect::<Vec<_>>().into_iter().for_each(|s| {
            b.passed(s, now);
        });
        assert_eq!(ledger::read(&ledger::write(&b), Et(0.0)), b, "{n}");
        ship.decoys = DECOYS;
    }
    let all = &b.account.entries;
    assert!(all.iter().any(|e| matches!(e.reason, Reason::Job { .. })));
    assert!(all.iter().any(|e| matches!(e.reason, Reason::Bought(..))));
    let m = Member {
        business: b,
        ..Member::new("x", "Ada", Class::Heron, Et(DATE))
    };
    let told = ledger::without(&m.encode());
    assert!(!told.contains("balance") && !told.contains("entry") && !told.contains("task"));
    let seen = Member::decode(&told).unwrap();
    assert_eq!((seen.ship, seen.id), (m.ship, m.id));
}

#[test]
fn freight_arrives_with_nobody_on_board_and_is_lost_with_the_ship() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let far = |j: &Job| {
        matches!(j.load, Load::People(n) if n <= 4) && j.legs == [Leg::Dock(Station::Tidewater)]
    };
    let job = s.take(a, Station::Carillon, far);
    let w = s.sees(a);
    let plan = w
        .departure(0)
        .plan(Station::Tidewater, Pace::Gentle, w.date + w.time);
    let p = plan.expect("there is a way").passage;
    let times = (p.ignition, p.arrive);
    s.players[a]
        .0
        .order(Order::Depart(p.goal, times, p.acceleration.0));
    s.run(1.0);
    s.cut(a);
    // From outside one sees it arrive, and the money with it, without a server.
    let morning = s.kept("Ada").by(Et(p.arrive.0 + 2.0 * HOUR));
    assert_eq!(morning.business.account.balance.0, OPENING.0 + job.pay.0);
    let entry = morning.business.account.entries[1];
    assert!(entry.at.0 >= p.arrive.0 && entry.at.0 < p.arrive.0 + 300.0);
    s.run(9.0 * HOUR);
    s.connect(a);
    s.run(0.3);
    assert_eq!(
        s.business(a).account.balance,
        morning.business.account.balance
    );
    assert_eq!(s.business(a).account.entries.len(), 2, "paid once");

    // Back with something for the Earth; the ship is lost on the way.
    let home = |j: &Job| {
        matches!(j.load, Load::People(n) if n <= 4) && j.legs == [Leg::Dock(Station::Carillon)]
    };
    s.take(a, Station::Tidewater, home);
    assert_eq!(s.business(a).tasks.len(), 1);
    // Straight down.
    s.put(a, Vec3::new(50e3, -300e3, 0.0), Vec3::ZERO);
    let world = &mut s.host.as_mut().unwrap().arena_mut().world;
    let ship = &mut world.fight.crafts[0].ship;
    ship.r = ship.r * (6_380e3 / ship.r.norm());
    s.run(1.0);
    assert!(s.business(a).tasks.is_empty());
    s.run(30.0);
    assert_eq!(docked(&s.ship(a)).station, Station::Carillon);
    assert_eq!(
        s.business(a).account.balance,
        morning.business.account.balance
    );
}

#[test]
fn a_station_sells_and_a_full_ship_cannot_be_changed_for_a_small_one() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Albatross, true);
    s.put(a, Vec3::new(50e3, 9e3, 0.0), Vec3::ZERO);
    s.deal(a, Deal::Buy(Ware::Fuel));
    assert_eq!(
        s.business(a).account.balance,
        OPENING,
        "nobody sells out here"
    );
    s.players[a].0.order(Order::Travel(Station::Carillon));
    s.run(0.5);
    // 0.3 of the hull of eleven Kestrels costs 13,200, and there are 2,000: a tenth and a half of 0.3.
    s.deal(a, Deal::Buy(Ware::Repairs));
    assert_eq!(s.business(a).account.balance.0, 0);
    let hull = 0.7 + 0.3 * 2_000.0 / 13_200.0;
    assert!((s.ship(a).hull - hull).abs() < 1e-9, "{}", s.ship(a).hull);
    assert!((s.kept("Ada").ship.hull - hull).abs() < 1e-9);
    let much = |j: &Job| {
        matches!(j.load, Load::Freight(_, t) if t > 60)
            || matches!(j.load, Load::People(n) if n > 16)
    };
    let job = s.take(a, Station::Carillon, much);
    for class in [Class::Kestrel, Class::Heron] {
        s.players[a].0.order(Order::Board(class));
        s.run(0.5);
        assert_eq!(s.ship(a).class, Class::Albatross);
    }
    s.deal(a, Deal::Drop(job.id));
    s.players[a].0.order(Order::Board(Class::Kestrel));
    s.run(0.5);
    assert_eq!(s.ship(a).class, Class::Kestrel);
}

/// Looking at a station: near and slow, by the real outline.
#[test]
fn an_inspection_counts_near_and_slow() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    s.players[a].0.order(Order::Travel(Station::Highwatch));
    s.run(0.5);
    let job = s.take(a, Station::Highwatch, |j| {
        j.legs[0] == Leg::Pass(Station::Longshore)
    });
    let done = |s: &Server| s.business(a).tasks[0].done;
    // Longshore is 3 km behind, some 130 m long, 65 m at most from its middle.
    let centre = Station::Longshore.centre();
    let by = |d| centre + Vec3::new(0.0, 0.0, d);
    s.put(a, by(600.0), Vec3::ZERO);
    assert_eq!(done(&s), 0, "too far");
    s.put(a, by(250.0), Vec3::new(0.0, 25.0, 0.0));
    assert_eq!(done(&s), 0, "too fast");
    s.put(a, by(250.0), Vec3::new(0.0, 10.0, 0.0));
    assert_eq!(done(&s), 1);
    s.players[a].0.order(Order::Travel(Station::Highwatch));
    s.run(0.5);
    let b = s.business(a);
    assert!(b.tasks.is_empty() && b.account.balance.0 == OPENING.0 + job.pay.0);
}

#[test]
fn scars_stay_and_are_the_same_for_everybody() {
    let mut s = Server::new();
    let a = s.join("Ada", Class::Kestrel, true);
    let b = s.join("Ben", Class::Heron, false);
    let high = Vec3::new(6.9e6, 0.0, 0.0);
    s.put(a, high, Vec3::new(0.0, 0.0, 7.6e3));
    let id = s.players[a].0.id().unwrap();
    let dent = Scar {
        mark: Mark::Dent,
        at: Vec3::new(21.5, -3.25, 4.0),
        way: Vec3::new(0.0, 0.6, -0.8),
        size: 1.25,
        since: 1.0,
    };
    let world = &mut s.host.as_mut().unwrap().arena_mut().world;
    world.fight.wear.set(id, 0.7, vec![dent]);
    // At the far end of Tidewater, 2.4 km from its middle.
    let yard = Thing::Station(Station::Tidewater, 0).id();
    let far = Vec3::new(0.0, -2_400.0, 30.0);
    world
        .fight
        .wear
        .set(yard, 1.0, vec![Scar { at: far, ..dent }]);
    s.run(1.0);
    let same = |x: &[Scar]| {
        let [y] = x else { panic!("{x:?}") };
        assert_eq!((y.mark, y.size), (dent.mark, dent.size));
        assert!((y.at - dent.at).norm() < 0.02 && (y.way - dent.way).norm() < 0.01);
    };
    for i in [a, b] {
        same(s.sees(i).fight.wear.of(id));
        assert!((s.sees(i).fight.wear.of(yard)[0].at - far).norm() < 0.1);
    }
    // Everybody leaves, the server forgets all but what is kept.
    s.cut(b);
    s.cut(a);
    assert!(s.host.is_none());
    same(&s.kept("Ada").scars);
    s.run(3600.0);
    s.connect(a);
    let id = s.players[a].0.id().unwrap();
    same(s.sees(a).fight.wear.of(id));
}
