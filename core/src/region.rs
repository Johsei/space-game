//! Local frame "Revier Erde" (Earth region) for the start region Earth–Moon (AP-12a).
//!
//! * Origin: the centre of the Earth (not the Earth–Moon barycentre).
//! * Axes: equatorial ICRF/J2000, the same axes as the heliocentric frame of the core.
//! * Inertial: the axes do not rotate with the Earth. Places on the rotating Earth
//!   (geostationary orbit) move in this frame.
//!
//! Because the axes are the same, the conversion to the heliocentric frame is a pure
//! translation by the Earth's heliocentric state (position and velocity). The Earth's state
//! is derived from the Earth–Moon barycentre of the planetary ephemeris and the Moon:
//! r_earth = r_emb − r_moon · m_moon / (m_earth + m_moon).

use crate::constants::EARTH_MOON_MASS_RATIO;
use crate::ephemeris::{Body, Ephemeris, EphemerisError};
use crate::moon::moon_state;
use crate::units::Et;
use crate::vec3::StateVector;

/// A state in the frame "Revier Erde": geocentric, equatorial ICRF/J2000, in m and m/s.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct EarthRegionState(pub StateVector);

/// m_moon / (m_earth + m_moon).
pub const MOON_MASS_FRACTION: f64 = 1.0 / (1.0 + EARTH_MOON_MASS_RATIO);

/// Heliocentric state of the Earth's centre (from the Earth–Moon barycentre and the Moon).
///
/// # Errors
/// [`EphemerisError`] if the ephemeris has no state for the Earth–Moon barycentre.
pub fn earth_heliocentric(eph: &impl Ephemeris, et: Et) -> Result<StateVector, EphemerisError> {
    let emb = eph.state(Body::EarthMoonBarycenter, et)?;
    let moon = moon_state(et);
    Ok(StateVector {
        r: emb.r - moon.r * MOON_MASS_FRACTION,
        v: emb.v - moon.v * MOON_MASS_FRACTION,
    })
}

impl EarthRegionState {
    /// The same state in the heliocentric frame (equatorial ICRF/J2000, Sun's centre).
    ///
    /// # Errors
    /// [`EphemerisError`] if the ephemeris has no state for the Earth at `et`.
    pub fn to_heliocentric(
        self,
        eph: &impl Ephemeris,
        et: Et,
    ) -> Result<StateVector, EphemerisError> {
        let earth = earth_heliocentric(eph, et)?;
        Ok(StateVector {
            r: earth.r + self.0.r,
            v: earth.v + self.0.v,
        })
    }

    /// A heliocentric state expressed in the frame "Revier Erde".
    ///
    /// # Errors
    /// [`EphemerisError`] if the ephemeris has no state for the Earth at `et`.
    pub fn from_heliocentric(
        helio: StateVector,
        eph: &impl Ephemeris,
        et: Et,
    ) -> Result<Self, EphemerisError> {
        let earth = earth_heliocentric(eph, et)?;
        Ok(Self(StateVector {
            r: helio.r - earth.r,
            v: helio.v - earth.v,
        }))
    }
}
