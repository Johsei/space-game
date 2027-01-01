//! The bodies of everybody a player has around them (AP-88): one [`Body`] each, which goes on from picture to picture.
//!
//! Lives beside the [`State`], not in it: every phone computes them for itself, only for those it shows.

use crate::limbs::{Body, Build, Cue, POINTS};
use crate::person::{Person, Who};
use crate::pilot::Attitude;
use crate::sortie::State;
use crate::station::spoke;
use crate::vec3::Vec3;

/// So many at most, the nearest first.
pub const MOST: usize = 24;
/// How hard a round of a handgun pushes the part it meets, m/s.
const ROUND: f64 = 1.7;

struct Member {
    who: Who,
    body: Body,
    /// Where they are for the one who looks, and how the axes of their place lie there.
    at: Vec3,
    turn: Attitude,
}

/// A body as the picture needs it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Posture {
    /// Whose.
    pub who: Who,
    /// Where the face looks, rad, in the axes of their place.
    pub face: f64,
    /// Whether nobody is at home.
    pub limp: bool,
    /// How often a foot has come down so far.
    pub steps: u32,
    /// The joints ([`crate::limbs`]) from [`Person::r`], m: to the left of the face, up, ahead.
    pub joints: [Vec3; POINTS],
}

/// Everybody around one player, and the player.
#[derive(Default)]
pub struct Troupe {
    members: Vec<Member>,
}

impl Troupe {
    /// Goes on by `dt`, s, to where everybody is in `state` around player `i`. `build` says how somebody is built.
    /// Those who sit are left out: a seat holds them.
    pub fn step(
        &mut self,
        dt: f64,
        state: &State,
        i: usize,
        build: impl Fn(Who) -> Build,
    ) -> Vec<Posture> {
        let own = Who::Player(state.fight.crafts[i].id);
        let me = state.whereabouts(i);
        let mut near: Vec<(Vec3, Who, Person, Attitude)> = state
            .people_near(i)
            .into_iter()
            .filter_map(|x| Some((x.person.r, x.who, person(state, x.who)?, x.turn)))
            .collect();
        near.push((me.r, own, me, Attitude::IDENTITY));
        near.retain(|(_, _, p, _)| !p.seated && p.trip.is_none());
        near.sort_by(|a, b| (a.0 - me.r).norm().total_cmp(&(b.0 - me.r).norm()));
        near.truncate(MOST);
        self.members.retain(|m| near.iter().any(|n| n.1 == m.who));
        near.into_iter()
            .map(|(at, who, p, turn)| {
                let cue = Cue::of(&p, p.felt(&state.motion_of(p.place)));
                let k = self.members.iter().position(|m| m.who == who);
                let k = k.unwrap_or_else(|| {
                    let body = Body::new(build(who), &cue);
                    self.members.push(Member {
                        who,
                        body,
                        at,
                        turn,
                    });
                    self.members.len() - 1
                });
                let m = &mut self.members[k];
                m.body.measure(build(who));
                (m.at, m.turn) = (at, turn);
                m.body
                    .step(dt, &cue, state.plan(p.place), state.shut(p.place));
                let face = m.body.face();
                let ahead = spoke(face);
                let left = Vec3::new(ahead.z, 0.0, -ahead.x);
                Posture {
                    who,
                    face,
                    limp: cue.task == crate::limbs::Task::Limp,
                    steps: m.body.steps(),
                    joints: m.body.points().map(|q| {
                        let q = q - p.r;
                        Vec3::new(q.dot(left), q.y, q.dot(ahead))
                    }),
                }
            })
            .collect()
    }

    /// A round has gone through somebody, `from` here `to` there in the axes of the one who looks.
    pub fn shot(&mut self, who: Who, from: Vec3, to: Vec3) {
        if let Some(m) = self.members.iter_mut().find(|m| m.who == who) {
            let way = m.turn.inverse().apply(to - from);
            let high = m.turn.inverse().apply(to - m.at).y;
            m.body.hit(high, way / way.norm().max(1e-9) * ROUND);
        }
    }
}

/// Somebody in the axes of their own place.
fn person(state: &State, who: Who) -> Option<Person> {
    match who {
        Who::Player(id) => state.fight.index(id).map(|k| state.whereabouts(k)),
        Who::Folk(id) => state.folk.iter().find(|f| f.id == id).map(|f| f.me),
    }
}
