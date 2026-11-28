//! Chebyshev ephemeris segments and the SGEPH v1 file format (see `docs/FORMATE.md`).

use core::cmp::Ordering;
use core::fmt;
use std::path::Path;

use crate::constants;
use crate::ephemeris::EphemerisError;
use crate::units::Et;
use crate::vec3::{StateVector, Vec3};

/// One time segment: position polynomials on [t0, t1].
#[derive(Clone, Debug, Default, PartialEq)]
pub struct ChebyshevSegment {
    /// Segment start.
    pub t0: Et,
    /// Segment end.
    pub t1: Et,
    /// degree + 1 coefficients for x, metres.
    pub cx: Vec<f64>,
    /// degree + 1 coefficients for y, metres.
    pub cy: Vec<f64>,
    /// degree + 1 coefficients for z, metres.
    pub cz: Vec<f64>,
}

impl ChebyshevSegment {
    /// Position and velocity (analytic derivative of the series) at `t`.
    /// Outside [t0, t1] the polynomials are extrapolated.
    #[must_use]
    pub fn evaluate(&self, t: Et) -> StateVector {
        let half_span = 0.5 * (self.t1.0 - self.t0.0);
        let tau = (t.0 - self.t0.0) / half_span - 1.0;
        let x = chebyshev_series(&self.cx, tau);
        let y = chebyshev_series(&self.cy, tau);
        let z = chebyshev_series(&self.cz, tau);
        StateVector {
            r: Vec3::new(x.value, y.value, z.value),
            v: Vec3::new(
                x.derivative / half_span,
                y.derivative / half_span,
                z.derivative / half_span,
            ),
        }
    }
}

/// Value and derivative (with respect to tau) of a Chebyshev series.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SeriesValue {
    /// Σ c_k T_k(τ).
    pub value: f64,
    /// Σ c_k T_k'(τ).
    pub derivative: f64,
}

/// Evaluate a Chebyshev series and its derivative at tau in [-1, 1].
#[must_use]
pub fn chebyshev_series(c: &[f64], tau: f64) -> SeriesValue {
    // Clenshaw recurrence for the value, plus T_k'(tau) via U_{k-1}: T_k' = k U_{k-1}.
    let (mut b1, mut b2) = (0.0, 0.0);
    for &ck in c.iter().skip(1).rev() {
        let b0 = 2.0 * tau * b1 - b2 + ck;
        b2 = b1;
        b1 = b0;
    }
    let value = c.first().copied().unwrap_or(0.0) + tau * b1 - b2;

    let mut derivative = 0.0;
    let (mut u_prev, mut u_curr) = (0.0, 1.0); // U_{-1}, U_0
    for (k, &ck) in c.iter().enumerate().skip(1) {
        derivative += k as f64 * ck * u_curr;
        let u_next = 2.0 * tau * u_curr - u_prev;
        u_prev = u_curr;
        u_curr = u_next;
    }
    SeriesValue { value, derivative }
}

/// Interpolate `position(t)` on [t0, t1] at the Chebyshev nodes of the first kind.
/// Used by tests and to build caches from other ephemeris sources.
#[must_use]
pub fn fit_segment(position: impl Fn(Et) -> Vec3, t0: Et, t1: Et, degree: u32) -> ChebyshevSegment {
    let n = degree as usize + 1;
    let nf = n as f64;
    let samples: Vec<Vec3> = (0..n)
        .map(|j| {
            let node = libm::cos(constants::PI * (j as f64 + 0.5) / nf);
            position(Et(t0.0 + 0.5 * (node + 1.0) * (t1.0 - t0.0)))
        })
        .collect();
    let mut s = ChebyshevSegment {
        t0,
        t1,
        cx: vec![0.0; n],
        cy: vec![0.0; n],
        cz: vec![0.0; n],
    };
    // Discrete orthogonality: c_k = (2/n) * sum_j f(x_j) T_k(x_j), with c_0 halved.
    for k in 0..n {
        let (mut sx, mut sy, mut sz) = (0.0, 0.0, 0.0);
        for (j, sample) in samples.iter().enumerate() {
            let tk = libm::cos(k as f64 * constants::PI * (j as f64 + 0.5) / nf);
            sx += sample.x * tk;
            sy += sample.y * tk;
            sz += sample.z * tk;
        }
        let scale = (if k == 0 { 1.0 } else { 2.0 }) / nf;
        s.cx[k] = sx * scale;
        s.cy[k] = sy * scale;
        s.cz[k] = sz * scale;
    }
    s
}

/// All segments of one body.
#[derive(Clone, Debug, PartialEq)]
pub struct ChebyshevBody {
    /// NAIF ID of the body.
    pub body_id: u32,
    /// NAIF ID of the reference centre (10 = Sun).
    pub center_id: u32,
    /// Polynomial degree n (n + 1 coefficients per axis).
    pub degree: u32,
    /// Contiguous segments, sorted by t0.
    pub segments: Vec<ChebyshevSegment>,
}

impl Default for ChebyshevBody {
    fn default() -> Self {
        Self {
            body_id: 0,
            center_id: 10,
            degree: 0,
            segments: Vec::new(),
        }
    }
}

impl ChebyshevBody {
    /// State at `t`.
    ///
    /// # Errors
    /// [`EphemerisError::ChebyshevOutOfRange`] outside the first t0 .. last t1.
    pub fn evaluate(&self, t: Et) -> Result<StateVector, EphemerisError> {
        let (Some(first), Some(last)) = (self.segments.first(), self.segments.last()) else {
            return Err(EphemerisError::ChebyshevOutOfRange);
        };
        if t < first.t0 || t > last.t1 {
            return Err(EphemerisError::ChebyshevOutOfRange);
        }
        // First segment whose end lies after t; t == last t1 belongs to the last segment.
        let idx = self
            .segments
            .partition_point(|s| s.t1 <= t)
            .min(self.segments.len() - 1);
        Ok(self.segments[idx].evaluate(t))
    }
}

/// Errors while reading or writing SGEPH data.
#[derive(Debug)]
pub enum SgephError {
    /// The data ends inside a field.
    UnexpectedEnd,
    /// The file does not start with the SGEPH magic.
    BadMagic,
    /// Unknown format version.
    UnsupportedVersion(u32),
    /// A segment has t1 <= t0.
    EmptySegment,
    /// A segment does not start where the previous one ended.
    NotContiguous,
    /// Bytes after the last body.
    TrailingData,
    /// A segment has a different number of coefficients than degree + 1.
    CoefficientCount,
    /// Reading or writing the file failed.
    Io(std::io::Error),
}

impl fmt::Display for SgephError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnexpectedEnd => f.write_str("SGEPH: unexpected end of data"),
            Self::BadMagic => f.write_str("SGEPH: bad magic"),
            Self::UnsupportedVersion(v) => write!(f, "SGEPH: unsupported version {v}"),
            Self::EmptySegment => f.write_str("SGEPH: segment with t1 <= t0"),
            Self::NotContiguous => f.write_str("SGEPH: segments not contiguous"),
            Self::TrailingData => f.write_str("SGEPH: trailing data"),
            Self::CoefficientCount => f.write_str("SGEPH: coefficient count does not match degree"),
            Self::Io(e) => write!(f, "SGEPH: {e}"),
        }
    }
}

impl std::error::Error for SgephError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}

const MAGIC: [u8; 8] = *b"SGEPH\0\0\0";
const VERSION: u32 = 1;

/// Little-endian reader over a byte slice (the format is little-endian on every host).
struct Reader<'a> {
    bytes: &'a [u8],
}

impl Reader<'_> {
    fn take<const N: usize>(&mut self) -> Result<[u8; N], SgephError> {
        let (head, rest) = self
            .bytes
            .split_first_chunk::<N>()
            .ok_or(SgephError::UnexpectedEnd)?;
        self.bytes = rest;
        Ok(*head)
    }

    fn u32(&mut self) -> Result<u32, SgephError> {
        self.take().map(u32::from_le_bytes)
    }

    fn f64(&mut self) -> Result<f64, SgephError> {
        self.take().map(f64::from_le_bytes)
    }

    fn doubles(&mut self, n: usize) -> Result<Vec<f64>, SgephError> {
        (0..n).map(|_| self.f64()).collect()
    }
}

/// A complete SGEPH file.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct ChebyshevFile {
    /// Bodies in file order.
    pub bodies: Vec<ChebyshevBody>,
}

impl ChebyshevFile {
    /// Body by NAIF ID.
    #[must_use]
    pub fn find(&self, body_id: u32) -> Option<&ChebyshevBody> {
        self.bodies.iter().find(|b| b.body_id == body_id)
    }

    /// Parse SGEPH bytes.
    ///
    /// # Errors
    /// [`SgephError`] on malformed input.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, SgephError> {
        let mut r = Reader { bytes };
        if r.take::<8>()? != MAGIC {
            return Err(SgephError::BadMagic);
        }
        let version = r.u32()?;
        if version != VERSION {
            return Err(SgephError::UnsupportedVersion(version));
        }
        let body_count = r.u32()?;
        // No pre-allocation from untrusted counts; the reader fails at the end of the data.
        let mut bodies = Vec::new();
        for _ in 0..body_count {
            let body_id = r.u32()?;
            let center_id = r.u32()?;
            let degree = r.u32()?;
            let segment_count = r.u32()?;
            let n = degree as usize + 1;
            let mut segments: Vec<ChebyshevSegment> = Vec::new();
            for _ in 0..segment_count {
                let t0 = Et(r.f64()?);
                let t1 = Et(r.f64()?);
                // partial_cmp so that NaN is rejected too.
                if t1.partial_cmp(&t0) != Some(Ordering::Greater) {
                    return Err(SgephError::EmptySegment);
                }
                if segments.last().is_some_and(|prev| prev.t1 != t0) {
                    return Err(SgephError::NotContiguous);
                }
                let cx = r.doubles(n)?;
                let cy = r.doubles(n)?;
                let cz = r.doubles(n)?;
                segments.push(ChebyshevSegment { t0, t1, cx, cy, cz });
            }
            bodies.push(ChebyshevBody {
                body_id,
                center_id,
                degree,
                segments,
            });
        }
        if !r.bytes.is_empty() {
            return Err(SgephError::TrailingData);
        }
        Ok(Self { bodies })
    }

    /// Serialise to SGEPH bytes.
    ///
    /// # Errors
    /// [`SgephError::CoefficientCount`] if a segment does not match its body's degree.
    pub fn to_bytes(&self) -> Result<Vec<u8>, SgephError> {
        let mut out = Vec::new();
        out.extend_from_slice(&MAGIC);
        out.extend_from_slice(&VERSION.to_le_bytes());
        out.extend_from_slice(&count_u32(self.bodies.len()).to_le_bytes());
        for body in &self.bodies {
            for v in [
                body.body_id,
                body.center_id,
                body.degree,
                count_u32(body.segments.len()),
            ] {
                out.extend_from_slice(&v.to_le_bytes());
            }
            let n = body.degree as usize + 1;
            for s in &body.segments {
                if s.cx.len() != n || s.cy.len() != n || s.cz.len() != n {
                    return Err(SgephError::CoefficientCount);
                }
                for v in [s.t0.0, s.t1.0]
                    .iter()
                    .chain(&s.cx)
                    .chain(&s.cy)
                    .chain(&s.cz)
                {
                    out.extend_from_slice(&v.to_le_bytes());
                }
            }
        }
        Ok(out)
    }

    /// Read an SGEPH file from an explicitly given path.
    ///
    /// # Errors
    /// [`SgephError`] if the file cannot be read or is malformed.
    pub fn read(path: &Path) -> Result<Self, SgephError> {
        Self::from_bytes(&std::fs::read(path).map_err(SgephError::Io)?)
    }

    /// Write an SGEPH file to an explicitly given path.
    ///
    /// # Errors
    /// [`SgephError`] if the data is inconsistent or the file cannot be written.
    pub fn write(&self, path: &Path) -> Result<(), SgephError> {
        std::fs::write(path, self.to_bytes()?).map_err(SgephError::Io)
    }
}

/// Counts in the format are u32; more than 4 billion bodies or segments are not representable.
fn count_u32(n: usize) -> u32 {
    u32::try_from(n).expect("SGEPH: more than u32::MAX entries")
}
