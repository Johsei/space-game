//! Host and clients over a line that is slow, uneven and breaks now and then (AP-26).

use std::collections::{BTreeMap, VecDeque};

use net::client::Client;
use net::host::Host;
use net::message::{Ask, Hello, Refusal, rounded};
use sim::arena::{Mode, Order, Pilot, Setup};
use sim::bots::{Skill, duel};
use sim::class::Class;
use sim::combat::{Controls, Happening};
use sim::person::{Place, Walk};
use sim::pilot::{Port, Station};
use sim::rng::Rng;
use sim::sortie::{Input, Phase, Start, State};
use sim::{Seconds, Vec3};

const ALONE: Setup = Setup {
    mode: Mode::Everyone,
    bots: 0,
    skill: Skill::Medium,
};

const CLASS: Class = Class::Kestrel;

/// One way of a line: bytes and when they arrive. Like TCP it keeps the order.
#[derive(Default)]
struct Way(VecDeque<(f64, Vec<u8>)>);

impl Way {
    fn send(&mut self, at: f64, bytes: Vec<u8>) {
        let at = self.0.back().map_or(at, |b| b.0.max(at));
        self.0.push_back((at, bytes));
    }

    fn arrived(&mut self, now: f64) -> Option<Vec<u8>> {
        self.0.pop_front_if(|x| x.0 <= now).map(|x| x.1)
    }
}

/// A player with a line to the host.
struct Player {
    client: Client,
    line: u32,
    up: Way,
    down: Way,
    connected: bool,
    /// One way, s, and how much longer it takes now and then.
    delay: f64,
    jitter: f64,
    /// Nothing gets through in this time.
    stall: (f64, f64),
}

struct Net {
    host: Host,
    players: Vec<Player>,
    time: f64,
    next_tick: f64,
    rng: Rng,
    lines: u32,
    bytes: usize,
    snapshots: usize,
    /// Whoever comes in is out of the docks already.
    afloat: bool,
    known: Vec<u32>,
}

impl Net {
    fn new(n: usize, setup: Setup, delay: f64, jitter: f64) -> Self {
        let mut net = Self {
            host: Host::new(5),
            players: Vec::new(),
            time: 0.0,
            next_tick: 0.0,
            rng: Rng::new(9, &[1]),
            lines: 0,
            bytes: 0,
            snapshots: 0,
            afloat: true,
            known: Vec::new(),
        };
        for i in 0..n {
            net.players.push(Player {
                client: Client::new(&format!("secret-{i}"), &format!("Pilot {i}"), CLASS, setup),
                line: 0,
                up: Way::default(),
                down: Way::default(),
                connected: false,
                delay,
                jitter,
                stall: (0.0, 0.0),
            });
            net.connect(i);
        }
        net
    }

    fn connect(&mut self, i: usize) {
        self.lines += 1;
        let p = &mut self.players[i];
        p.line = self.lines;
        p.connected = true;
        (p.up, p.down) = Default::default();
        p.client.connected();
    }

    fn cut(&mut self, i: usize) {
        self.players[i].connected = false;
        self.players[i].up = Way::default();
        self.host.hang_up(self.players[i].line);
    }

    /// One picture of `dt` for everybody.
    fn frame(&mut self, dt: f64, mut input: impl FnMut(usize, &mut Client) -> Input) {
        self.time += dt;
        let now = self.time;
        for i in 0..self.players.len() {
            let p = &mut self.players[i];
            while let Some(b) = p.down.arrived(now) {
                assert!(p.client.receive(&b));
            }
            let x = input(i, &mut p.client);
            p.client.advance(Seconds(dt), &x);
            for b in p.client.letters() {
                if p.connected {
                    let at = now + p.delay + p.jitter * self.rng.next_f64();
                    p.up.send(
                        if at < p.stall.1 && at > p.stall.0 {
                            p.stall.1
                        } else {
                            at
                        },
                        b,
                    );
                }
            }
            while let Some(b) = p.up.arrived(now) {
                assert!(self.host.receive(p.line, &b));
            }
        }
        let arena = self.host.arena_mut();
        for i in 0..arena.seats.len() {
            let id = arena.seats[i].id;
            if self.afloat && arena.seats[i].pilot == Pilot::Player && !self.known.contains(&id) {
                self.known.push(id);
                arena.world.begin(i, Start::Harbour(i as u32));
            }
        }
        while self.next_tick <= now {
            self.next_tick += 0.05;
            self.host.tick();
        }
        for l in self.host.letters() {
            self.bytes += l.bytes.len();
            self.snapshots += 1;
            if let Some(p) = self.players.iter_mut().find(|p| p.line == l.line) {
                let at = now + p.delay + p.jitter * self.rng.next_f64();
                p.down.send(
                    if at < p.stall.1 && at > p.stall.0 {
                        p.stall.1
                    } else {
                        at
                    },
                    l.bytes,
                );
            }
        }
    }
}

/// Sticks that never rest.
fn restless(t: f64) -> Input {
    let mut x = Input::default();
    x.rules.steering = sim::helm::Steering::Direct;
    x.controls = Controls {
        yaw: libm::sin(t * 1.3) * 0.8,
        pitch: libm::cos(t * 0.7) * 0.5,
        up: libm::sin(t * 2.1),
        right: libm::cos(t * 0.4),
        throttle: 0.5 + 0.5 * libm::sin(t),
        ..Controls::default()
    };
    x
}

/// Place of the player's ship in the picture: from the origin that moves along with the orbit.
fn in_picture(c: &Client) -> Option<Vec3> {
    let s = c.shown()?;
    let i = s.fight.index(s.own)?;
    Some(s.fight.crafts[i].ship.r - s.flights[i].origin)
}

#[test]
fn both_sides_calculate_the_same_to_the_last_bit() {
    let mut net = Net::new(1, ALONE, 0.075, 0.03);
    let mut at_client = BTreeMap::new();
    let mut compared = 0;
    for n in 0..60 * 30 {
        let t = f64::from(n) / 60.0;
        net.frame(1.0 / 60.0, |_, _| restless(t));
        let c = &net.players[0].client;
        let (Some(id), Some(seen), Some(now)) = (c.id(), c.seen(), c.world()) else {
            continue;
        };
        let number = seen.done + (c.ahead().0 * 60.0).round() as u32;
        at_client.insert(number, now.fight.crafts[now.fight.index(id).unwrap()].ship);
        // What the host has made of the same steps. Skip the start, where it still waited.
        if let Some(guess) = at_client.get(&seen.done).filter(|_| t > 5.0) {
            let i = seen.world.fight.index(id).unwrap();
            if seen.missed == net.players[0].client.seen().unwrap().missed {
                assert_eq!(
                    *guess, seen.world.fight.crafts[i].ship,
                    "step {}",
                    seen.done
                );
                compared += 1;
            }
        }
    }
    assert!(compared > 1_000, "{compared}");
}

#[test]
fn the_own_ship_never_jerks() {
    // 150 ms there and back, uneven, and half a second without anything.
    let mut net = Net::new(1, ALONE, 0.075, 0.05);
    net.players[0].stall = (12.0, 12.5);
    let (mut last, mut speed) = (None, None::<Vec3>);
    let mut worst: f64 = 0.0;
    for n in 0..60 * 25 {
        let t = f64::from(n) / 60.0;
        net.frame(1.0 / 60.0, |_, _| restless(t));
        let Some(place) = in_picture(&net.players[0].client) else {
            continue;
        };
        if let Some(from) = last.replace(place) {
            let v = (place - from) * 60.0;
            if let Some(before) = speed.replace(v)
                && t > 5.0
            {
                worst = worst.max((v - before).norm() / 60.0);
            }
        }
    }
    // Full thrust alone changes the way per picture by 1.4 cm. After the pause the ship really is
    // somewhere else, by tens of metres; the picture must get there gently.
    println!("largest change of the way from one picture to the next: {worst} m");
    assert!(worst < 0.6, "{worst}");
}

#[test]
fn the_other_ship_is_almost_where_it_is() {
    // Both fly wildly. What one sees of the other is compared with what the other sees itself.
    let mut net = Net::new(2, ALONE, 0.05, 0.01);
    let mut worst: f64 = 0.0;
    let mut sum = 0.0;
    let mut n_seen = 0;
    for n in 0..60 * 30 {
        let t = f64::from(n) / 60.0;
        net.frame(1.0 / 60.0, |i, _| restless(t + 7.0 * i as f64));
        let [a, b] = [&net.players[0].client, &net.players[1].client];
        let (Some(a), Some(b)) = (a.shown(), b.shown()) else {
            continue;
        };
        if t < 5.0 || a.fight.crafts.len() < 2 || b.fight.crafts.len() < 2 {
            continue;
        }
        // The distance between the ships, as both see it.
        let gap = |s: &sim::sortie::State| {
            let other = usize::from(s.fight.crafts[0].id == s.own);
            (s.fight.crafts[other].ship.r - s.fight.crafts[1 - other].ship.r).norm()
        };
        let d = (gap(&a) - gap(&b)).abs();
        worst = worst.max(d);
        sum += d;
        n_seen += 1;
    }
    let mean = sum / f64::from(n_seen);
    println!("difference of the distance: mean {mean} m, worst {worst} m");
    assert!(mean < 1.5 && worst < 8.0, "mean {mean}, worst {worst}");
}

#[test]
fn a_fight_over_the_line_ends_the_same_for_all() {
    // The computer flies for both players and sees only what their clients show.
    let mut net = Net::new(2, ALONE, 0.075, 0.03);
    for _ in 0..60 {
        net.frame(1.0 / 60.0, |_, _| Input::default());
    }
    for i in 0..2 {
        let start = Start::Meeting(3 * i as u32);
        net.host.arena_mut().world.begin(i, start);
    }
    let mut heard = [0, 0];
    let mut told = 0;
    // The better one wins at some point; then one more second, so that everybody hears about it.
    let mut left = 60;
    for _ in 0..60 * 300 {
        net.frame(1.0 / 60.0, |i, c| {
            let Some(s) = c.shown() else {
                return Input::default();
            };
            let me = s.fight.index(s.own).unwrap();
            let (x, shot) = duel(&s, me, [Skill::Hard, Skill::Easy][i]);
            if let Some(target) = shot {
                c.order(Order::Launch(target));
            }
            x
        });
        for (p, heard) in net.players.iter_mut().zip(&mut heard) {
            let events = p.client.events();
            *heard += events
                .iter()
                .filter(|e| e.what == Happening::ShipDown)
                .count();
        }
        let seats = &net.host.arena().seats;
        told = seats.iter().map(|s| s.lost as usize).sum::<usize>();
        left -= i32::from(told > 0);
        if left == 0 {
            break;
        }
    }
    let shots: u32 = {
        let f = &net.host.arena().world.fight;
        f.crafts
            .iter()
            .map(|c| c.tally.missiles_down + c.tally.missiles_dodged + c.tally.missiles_hit)
            .sum()
    };
    assert!(shots > 2, "orders arrive: {shots}");
    assert!(told > 0, "somebody loses within five minutes");
    // At most the very last one is still under way.
    for h in heard {
        assert!(told - h <= 1, "{h} of {told}");
    }
    // Everybody lets go; then all see the same world.
    let mut quiet = Input::default();
    quiet.rules.steering = sim::helm::Steering::Direct;
    for _ in 0..60 * 20 {
        net.frame(1.0 / 60.0, |_, _| quiet);
    }
    let f = &net.host.arena().world.fight;
    let gap = f.crafts[0].ship.r - f.crafts[1].ship.r;
    for p in &net.players {
        let s = p.client.shown().unwrap();
        let c = &s.fight.crafts;
        let (a, b) = (
            s.fight.index(f.crafts[0].id).unwrap(),
            s.fight.index(f.crafts[1].id).unwrap(),
        );
        // Shown is up to a quarter of a second later than at the host.
        let v = (f.crafts[0].ship.v - f.crafts[1].ship.v).norm();
        assert!((c[a].ship.r - c[b].ship.r - gap).norm() < 0.5 + v * 0.3);
        for (x, y) in [(a, 0), (b, 1)] {
            assert!((c[x].ship.hull - f.crafts[y].ship.hull).abs() < 1e-3);
        }
        assert_eq!(p.client.roster().entries.len(), 2);
    }
}

#[test]
fn a_broken_connection_costs_nothing() {
    let mut net = Net::new(2, ALONE, 0.05, 0.02);
    let push = |net: &mut Net, seconds: u32| {
        for _ in 0..seconds * 60 {
            net.frame(1.0 / 60.0, |_, _| restless(1.0));
        }
    };
    push(&mut net, 5);
    let id = net.players[0].client.id();
    net.cut(0);
    push(&mut net, 1);
    let seat = |net: &Net| net.host.arena().seats[0];
    assert_eq!(seat(&net).pilot, Pilot::Computer);
    let away = net.players[1].client.roster().entries[0].clone();
    assert_eq!(
        (away.pilot, away.name.as_str()),
        (Pilot::Computer, "Pilot 0")
    );
    push(&mut net, 60);
    net.connect(0);
    push(&mut net, 3);
    assert_eq!(net.players[0].client.id(), id);
    assert_eq!(seat(&net).pilot, Pilot::Player);
    assert!(net.players[0].client.silent().0 < 0.2);

    // Away for more than two minutes: the ship leaves the room.
    net.cut(0);
    push(&mut net, 115);
    assert_eq!(net.host.arena().seats.len(), 2);
    push(&mut net, 10);
    assert_eq!(net.host.arena().seats.len(), 1);
    // Whoever comes back later starts anew.
    net.connect(0);
    push(&mut net, 2);
    assert_ne!(net.players[0].client.id(), id);
    assert_eq!(net.host.arena().seats.len(), 2);
}

#[test]
fn a_silent_line_hands_over_to_the_computer_and_back() {
    // A phone in the pocket: the connection stays, but nothing comes.
    let mut net = Net::new(1, ALONE, 0.05, 0.0);
    for _ in 0..300 {
        net.frame(1.0 / 60.0, |_, _| restless(1.0));
    }
    let now = net.time;
    net.players[0].stall = (now, now + 6.0);
    for _ in 0..300 {
        net.frame(1.0 / 60.0, |_, _| restless(1.0));
    }
    assert_eq!(net.host.arena().seats[0].pilot, Pilot::Computer);
    let c = &net.players[0].client;
    assert!(c.silent().0 > 4.0 && c.ahead().0 <= 2.01, "it waits");
    for _ in 0..300 {
        net.frame(1.0 / 60.0, |_, _| restless(1.0));
    }
    assert_eq!(net.host.arena().seats[0].pilot, Pilot::Player);
    let ahead = net.players[0].client.ahead().0;
    assert!(ahead < 0.6, "no lasting delay after a hiccup: {ahead}");
}

#[test]
fn the_delay_stays_as_small_as_the_line_allows() {
    for (delay, jitter, most) in [(0.02, 0.005, 0.2), (0.075, 0.01, 0.31), (0.075, 0.06, 0.45)] {
        let mut net = Net::new(1, ALONE, delay, jitter);
        let mut late = 0;
        for n in 0..60 * 60 {
            net.frame(1.0 / 60.0, |_, _| restless(f64::from(n) / 60.0));
            if n == 60 * 20 {
                late = net.host.arena().world.fight.steps;
            }
        }
        assert!(late > 0);
        let c = &net.players[0].client;
        let missed = c.seen().unwrap().missed;
        println!("{delay} {jitter}: ahead {} missed {missed}", c.ahead().0);
        assert!(c.ahead().0 < most, "{delay} {jitter}: {}", c.ahead().0);
    }
}

#[test]
fn orders_work_over_the_line() {
    let mut net = Net::new(1, ALONE, 0.075, 0.02);
    for _ in 0..120 {
        net.frame(1.0 / 60.0, |_, _| Input::default());
    }
    net.host
        .arena_mut()
        .world
        .begin(0, Start::Docked(Port::HIGHWATCH));
    for _ in 0..60 {
        net.frame(1.0 / 60.0, |_, _| Input::default());
    }
    let phase = |c: &Client| c.world().unwrap().flights[0].phase;
    assert!(matches!(phase(&net.players[0].client), Phase::Docked(_)));
    net.players[0].client.order(Order::Undock);
    net.frame(1.0 / 60.0, |_, _| Input::default());
    net.frame(1.0 / 60.0, |_, _| Input::default());
    assert_eq!(phase(&net.players[0].client), Phase::Free, "at once here");
    assert!(matches!(
        net.host.arena().world.flights[0].phase,
        Phase::Docked(_)
    ));
    for _ in 0..30 {
        net.frame(1.0 / 60.0, |_, _| Input::default());
    }
    assert_eq!(
        net.host.arena().world.flights[0].phase,
        Phase::Free,
        "and there"
    );
}

#[test]
fn the_room_has_a_door() {
    let mut net = Net::new(9, ALONE, 0.02, 0.0);
    let go = |net: &mut Net| {
        for _ in 0..30 {
            net.frame(1.0 / 60.0, |_, _| Input::default());
        }
    };
    go(&mut net);
    assert_eq!(net.players[8].client.refused(), Some(Refusal::Full));
    assert_eq!(net.host.arena().seats.len(), 8);

    // The same player on a second device: the first one is told.
    net.players[8].client = Client::new("secret-3", "Pilot 3", CLASS, ALONE);
    net.connect(8);
    go(&mut net);
    assert_eq!(net.players[3].client.refused(), Some(Refusal::Elsewhere));
    assert_eq!(
        net.players[8].client.id(),
        Some(net.host.arena().seats[3].id)
    );

    // Another version does not get in.
    let hello = Ask::Hello(Hello {
        version: net::version() ^ 1,
        key: "secret-x".into(),
        name: "X".into(),
        class: CLASS,
        setup: ALONE,
        found: false,
        look: 0,
    });
    let mut host = Host::new(1);
    host.receive(1, &hello.encode());
    let letters = host.letters();
    assert!(letters[0].last);
    let mut c = Client::new("secret-x", "X", CLASS, ALONE);
    c.receive(&letters[0].bytes);
    assert_eq!(c.refused(), Some(Refusal::Version));
}

#[test]
fn only_the_captain_starts_all_over() {
    let mut net = Net::new(2, ALONE, 0.02, 0.0);
    let go = |net: &mut Net| {
        for _ in 0..30 {
            net.frame(1.0 / 60.0, |_, _| Input::default());
        }
    };
    go(&mut net);
    let waves = Setup {
        mode: Mode::Together,
        bots: 0,
        skill: Skill::Hard,
    };
    net.players[1].client.restart(waves);
    go(&mut net);
    assert_eq!(net.host.arena().setup, ALONE);
    let captain = net.players[1].client.roster().captain;
    assert_eq!(Some(captain), net.players[0].client.id());
    net.players[0].client.restart(waves);
    go(&mut net);
    assert_eq!(net.host.arena().setup, waves);
    assert_eq!(net.players[1].client.roster().setup, waves);
}

#[test]
fn nonsense_does_no_harm() {
    let mut rng = Rng::new(77, &[3]);
    let mut net = Net::new(1, ALONE, 0.0, 0.0);
    for _ in 0..60 {
        net.frame(1.0 / 60.0, |_, _| restless(1.0));
    }
    let line = net.players[0].line;
    let real = net.players[0].client.seen().unwrap().clone();
    let good = net::message::snapshot(net.host.arena(), 0, Default::default(), (&[], &[]));
    let mut c = Client::new("secret-0", "", CLASS, ALONE);
    c.receive(&net::message::Tell::Welcome(real.world.own).encode());
    for n in 0..20_000_u32 {
        let length = (rng.next_f64() * 80.0) as usize;
        let mut bytes: Vec<u8> = (0..length)
            .map(|_| (rng.next_f64() * 256.0) as u8)
            .collect();
        if let Some(b) = bytes.first_mut() {
            *b %= 4;
        }
        net.host.receive(line, &bytes);
        net.host.receive(line + 1, &bytes);
        c.receive(&bytes);
        // A real message with one wrong byte, or cut off.
        let mut hurt = good.clone();
        let at = (rng.next_f64() * hurt.len() as f64) as usize;
        if n % 2 == 0 {
            hurt[at] ^= 1 << (n / 2 % 8);
        } else {
            hurt.truncate(at);
        }
        if c.receive(&hurt) {
            c.advance(Seconds(0.02), &Input::default());
            let _ = c.shown();
        }
        if n % 200 == 0 {
            net.host.tick();
            net.host.letters();
        }
    }
    let ship = &net.host.arena().world.fight.crafts[0].ship;
    assert!(ship.r.norm().is_finite() && ship.v.norm().is_finite());
}

#[test]
fn packets_are_small() {
    let setup = Setup {
        mode: Mode::Everyone,
        bots: 5,
        skill: Skill::Hard,
    };
    let mut net = Net::new(3, setup, 0.02, 0.0);
    for _ in 0..60 * 60 {
        net.frame(1.0 / 60.0, |_, _| restless(1.0));
    }
    let mean = net.bytes / net.snapshots;
    println!(
        "{mean} bytes a packet, {} kB/s for each player",
        mean * 20 / 1000
    );
    // One TCP segment holds about 1400. Since missiles are loaded from a magazine more of them fly.
    assert!(mean < 1_350, "{mean}");
}

#[test]
fn a_ship_waits_while_its_player_still_loads() {
    let mut host = Host::new(1);
    let mut slow = Client::new("secret-slow", "Slow", CLASS, ALONE);
    slow.connected();
    for x in slow.letters() {
        assert!(host.receive(1, &x));
    }
    let place = |h: &Host| {
        let w = &h.arena().world;
        w.fight.crafts[0].ship.r - w.flights[0].origin
    };
    host.tick();
    let from = place(&host);
    // Ten seconds of building the picture; after three the ship's computer takes over.
    for _ in 0..200 {
        host.tick();
    }
    assert!((place(&host) - from).norm() < 1.0);
}

/// Two players at Carillon's docks with different ships: each sees the other's in its berth,
/// the traffic is in the same place for both, and changing ships works over the line.
#[test]
fn ships_and_traffic_are_the_same_for_everybody() {
    let mut net = Net::new(0, ALONE, 0.05, 0.01);
    net.afloat = false;
    for (i, class) in [Class::Heron, Class::Albatross].into_iter().enumerate() {
        net.players.push(Player {
            client: Client::new(&format!("secret-{i}"), "Pilot", class, ALONE),
            line: 0,
            up: Way::default(),
            down: Way::default(),
            connected: false,
            delay: 0.05,
            jitter: 0.01,
            stall: (0.0, 0.0),
        });
        net.connect(i);
    }
    let go = |net: &mut Net, seconds: u32| {
        for _ in 0..seconds * 60 {
            net.frame(1.0 / 60.0, |_, _| Input::default());
        }
    };
    go(&mut net, 2);
    let ships = |c: &Client| {
        let w = c.world().expect("in the room");
        let mut all: Vec<_> = w.fight.crafts.iter().zip(&w.flights).collect();
        all.sort_by_key(|x| x.0.id);
        all.iter()
            .map(|(c, f)| (c.ship.class, f.phase))
            .collect::<Vec<_>>()
    };
    let there = ships(&net.players[0].client);
    assert_eq!(there, ships(&net.players[1].client));
    assert_eq!(
        there.iter().map(|x| x.0).collect::<Vec<_>>(),
        [Class::Heron, Class::Albatross]
    );
    let berths: Vec<Port> = there
        .iter()
        .map(|x| match x.1 {
            Phase::Docked(p) => p,
            _ => panic!("docked"),
        })
        .collect();
    assert!(berths[0] != berths[1]);
    assert!(berths.iter().all(|p| p.station == Station::Carillon));

    // The timetable at the same moment.
    let (a, b) = (&net.players[0].client, &net.players[1].client);
    let (a, b) = (a.world().unwrap(), b.world().unwrap());
    assert!(a.vessels.len() >= 10);
    let at = sim::civil::vessels(sim::body::Body::Earth, a.traffic.unwrap() + a.time);
    assert_eq!(a.vessels, at);
    assert_eq!(a.traffic, b.traffic);
    assert_eq!(a.traffic, net.host.arena().world.traffic);

    net.players[0].client.order(Order::Board(Class::Kestrel));
    net.players[0]
        .client
        .order(Order::AimFor(Station::Longshore));
    go(&mut net, 1);
    for p in &net.players {
        assert_eq!(ships(&p.client)[0], (Class::Kestrel, there[0].1));
    }
    let goal = net.host.arena().world.flights[0].goal;
    assert_eq!(goal, Port::LONGSHORE);
    // It stays the ship of that player, also after a new connection.
    net.cut(0);
    go(&mut net, 1);
    net.connect(0);
    go(&mut net, 1);
    assert_eq!(ships(&net.players[1].client)[0].0, Class::Kestrel);
    // Undocked and flown on autopilot the picture stays right to the last bit.
    net.players[0].client.order(Order::Undock);
    let mut worst: f64 = 0.0;
    for n in 0..60 * 60 {
        net.frame(1.0 / 60.0, |_, _| {
            let mut x = Input::default();
            x.orders.berth = true;
            x.orders.autopilot = true;
            x
        });
        let c = &net.players[0].client;
        let (Some(s), Some(w)) = (c.shown(), c.world()) else {
            continue;
        };
        if n > 60 {
            let i = s.fight.index(s.own).unwrap();
            let glide = s.fight.crafts[i].ship.r - w.fight.crafts[i].ship.r;
            // Less than the way of one step.
            let step = w.fight.crafts[i].ship.v.norm() / 60.0;
            worst = worst.max(glide.norm() - step);
        }
    }
    assert!(worst < 0.01, "{worst}");
    let w = &net.host.arena().world;
    assert_eq!(w.flights[0].phase, Phase::Free);
    assert_eq!(w.flights[0].bump.0, 0.0);
}

#[test]
fn a_ship_is_boarded_and_taken_over_the_line() {
    let mut net = Net::new(2, ALONE, 0.06, 0.02);
    net.frame(0.05, |_, _| Input::default());
    for _ in 0..90 {
        net.frame(1.0 / 60.0, |_, _| Input::default());
    }
    let ids: Vec<u32> = net.host.arena().seats.iter().map(|s| s.id).collect();
    let world = &mut net.host.arena_mut().world;
    for i in 0..2 {
        world.begin(i, Start::Meeting(0));
    }
    let r = world.fight.crafts[0].ship.r;
    let c = &mut world.fight.crafts[1].ship;
    c.r = r + Vec3::new(900.0, 0.0, 0.0);
    // Nothing of it fires.
    c.damage.mounts = u8::MAX;
    for _ in 0..30 {
        net.frame(1.0 / 60.0, |_, _| Input::default());
    }
    net.players[0].client.order(Order::GoOver(ids[1], true));
    let still = || {
        let mut x = Input::default();
        x.rules.steering = sim::helm::Steering::Direct;
        x.controls.halt = true;
        x
    };
    let walk = |n: u32| Walk {
        ahead: libm::sin(f64::from(n) * 0.01),
        facing: f64::from(n) * 0.02,
        pitch: 0.1,
        jump: n.is_multiple_of(90),
        duck: n % 200 > 150,
        armed: true,
        fire: n.is_multiple_of(40),
        ..Walk::default()
    };
    let mut guesses = BTreeMap::new();
    let (mut same, mut all, mut shots, mut heard) = (0, 0, 0, Vec::new());
    for n in 0..60 * 40 {
        net.frame(1.0 / 60.0, |i, _| Input {
            walk: if i == 0 { walk(n) } else { Walk::default() },
            ..still()
        });
        for (i, p) in net.players.iter_mut().enumerate() {
            shots += if i == 1 { p.client.shots().len() } else { 0 };
            heard.extend(p.client.events().iter().filter(|_| i == 1).map(|e| e.what));
        }
        let c = &net.players[0].client;
        let (Some(seen), Some(now)) = (c.seen(), c.world()) else {
            continue;
        };
        let inside = |s: &State| {
            let p = s.flights[s.fight.index(s.own).unwrap()].person;
            (p.place == Place::Ship(ids[1]) && p.out <= 0.0).then_some(p)
        };
        let number = seen.done + (c.ahead().0 * 60.0).round() as u32;
        guesses.insert(number, inside(now));
        if let (Some(Some(a)), Some(b)) = (guesses.get(&seen.done), inside(&seen.world)) {
            all += 1;
            // What others do to them the phone cannot know: only the way and the gun.
            same += u32::from((a.r - b.r).norm() < 0.02 && a.gun.rounds == b.gun.rounds);
        }
    }
    assert!(all > 200 && same * 10 > all * 9, "{same} of {all}");
    assert!(shots > 3, "{shots} shots seen by the other one");
    for what in [Happening::Boarding, Happening::Latched, Happening::BrokenIn] {
        assert!(heard.contains(&what), "{what:?} in {heard:?}");
    }
}

#[test]
fn a_mark_survives_the_wire() {
    use sim::sortie::{Mark, Orders, Pointing};
    for mark in [
        Mark::Station(Station::Longshore),
        Mark::Vessel(11),
        Mark::Ship(70_000),
    ] {
        let x = Input {
            orders: Orders {
                pointing: Pointing::Mark(mark),
                ..Orders::default()
            },
            ..Input::default()
        };
        assert_eq!(rounded(&x).orders.pointing, x.orders.pointing);
        // And what the guns are to fire at, with a mark or without.
        for target in [0, 9, 70_000] {
            let mut x = x;
            x.controls.target = target;
            assert_eq!(rounded(&x), x);
        }
    }
}
