//! Bindings of the other ships in the region (AP-09). Translation only.

use std::sync::Arc;

use sim::ephemeris::equatorial_to_ecliptic;
use sim::traffic::{ShipClass as CoreShipClass, Traffic as CoreTraffic};
use sim::{Et, Vec3};

use crate::chart::ChartPoint;
use crate::game::Place;
use crate::scene::Point3;

/// Type of ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum ShipClass {
    /// Freighter.
    Freighter,
    /// Passenger liner.
    Liner,
    /// Tug.
    Tug,
    /// Patrol ship.
    Patrol,
}

/// What the own ship knows of another ship.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct ContactView {
    /// Stable number of the ship.
    pub id: u32,
    /// Name from the transponder, `None`: no transponder.
    pub name: Option<String>,
    /// Class from the transponder.
    pub class: Option<ShipClass>,
    /// Position one light time ago, geocentric in the ecliptic of J2000, m.
    pub position: Point3,
    /// The same on the chart of the region.
    pub chart: ChartPoint,
    /// Age of the information in seconds.
    pub age_s: f64,
    /// Whether its drive burnt.
    pub burning: bool,
    /// Direction of its nose, ecliptic.
    pub nose: Point3,
    /// Distance from the observer in m.
    pub distance_m: f64,
    /// Destination from the transponder.
    pub destination: Option<Place>,
    /// Where it is docked.
    pub docked_at: Option<Place>,
}

/// The traffic around a moment. Opening costs some milliseconds per ship: keep it while
/// `covers` holds.
#[derive(Debug, uniffi::Object)]
pub struct Traffic {
    inner: CoreTraffic,
}

#[uniffi::export]
impl Traffic {
    /// Plan the traffic of a game around `et`.
    #[uniffi::constructor]
    #[must_use]
    pub fn around(seed: u32, et: f64) -> Arc<Self> {
        Arc::new(Self {
            inner: CoreTraffic::around(u64::from(seed), Et(et)),
        })
    }

    /// Whether `seen_from` can answer for `et`.
    #[must_use]
    pub fn covers(&self, et: f64) -> bool {
        self.inner.covers(Et(et))
    }

    /// Everything an observer sees at `et`. `observer`: geocentric, equatorial, like
    /// `GameView.position`.
    #[must_use]
    pub fn seen_from(&self, observer: Point3, et: f64) -> Vec<ContactView> {
        let here = Vec3::new(observer.x_m, observer.y_m, observer.z_m);
        self.inner
            .seen_from(here, Et(et))
            .into_iter()
            .map(|c| ContactView {
                id: c.id,
                name: c.name.map(str::to_owned),
                class: c.class.map(|k| match k {
                    CoreShipClass::Freighter => ShipClass::Freighter,
                    CoreShipClass::Liner => ShipClass::Liner,
                    CoreShipClass::Tug => ShipClass::Tug,
                    CoreShipClass::Patrol => ShipClass::Patrol,
                }),
                position: equatorial_to_ecliptic(c.state.r).into(),
                chart: sim::chart::point(c.state.r, Et(et)).into(),
                age_s: c.age.0,
                burning: c.burning,
                nose: equatorial_to_ecliptic(c.nose).into(),
                distance_m: (c.state.r - here).norm(),
                destination: c.destination.map(Into::into),
                docked_at: c.docked.map(Into::into),
            })
            .collect()
    }
}
