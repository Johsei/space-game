//! Numbers as bytes. Little endian; small counts take one byte. Reading never fails hard:
//! anything can come over a network.

use sim::Vec3;
use sim::pilot::Attitude;

/// Collects bytes.
#[derive(Clone, Debug, Default)]
pub struct Writer(pub Vec<u8>);

/// Whole number of steps in `x`, as far as it fits.
#[allow(clippy::cast_possible_truncation)]
fn whole(x: f64, step: f64, most: f64) -> i64 {
    // Casts of floats to integers saturate and turn NaN into 0.
    (x / step).round().clamp(-most, most) as i64
}

impl Writer {
    /// One byte.
    pub fn byte(&mut self, x: u8) {
        self.0.push(x);
    }

    /// A count: seven bits per byte.
    pub fn count(&mut self, mut x: u32) {
        while x >= 0x80 {
            self.byte((x & 0x7f) as u8 | 0x80);
            x >>= 7;
        }
        self.byte(x as u8);
    }

    /// A number bit for bit.
    pub fn exact(&mut self, x: f64) {
        self.0.extend_from_slice(&x.to_le_bytes());
    }

    /// A vector bit for bit.
    pub fn exact3(&mut self, v: Vec3) {
        for x in [v.x, v.y, v.z] {
            self.exact(x);
        }
    }

    /// Two bytes in units of `step`.
    pub fn short(&mut self, x: f64, step: f64) {
        let n = whole(x, step, f64::from(i16::MAX)) as i16;
        self.0.extend_from_slice(&n.to_le_bytes());
    }

    /// Three times two bytes.
    pub fn short3(&mut self, v: Vec3, step: f64) {
        for x in [v.x, v.y, v.z] {
            self.short(x, step);
        }
    }

    /// Three times four bytes.
    pub fn long3(&mut self, v: Vec3, step: f64) {
        for x in [v.x, v.y, v.z] {
            let n = whole(x, step, f64::from(i32::MAX)) as i32;
            self.0.extend_from_slice(&n.to_le_bytes());
        }
    }

    /// An attitude in eight bytes.
    pub fn attitude(&mut self, a: Attitude) {
        self.short3(a.v, UNIT);
        self.short(a.w, UNIT);
    }

    /// A text of at most 255 bytes.
    pub fn text(&mut self, s: &str) {
        let bytes = &s.as_bytes()[..s.len().min(255)];
        self.byte(bytes.len() as u8);
        self.0.extend_from_slice(bytes);
    }

    /// A text of any length.
    pub fn page(&mut self, s: &str) {
        self.count(s.len() as u32);
        self.0.extend_from_slice(s.as_bytes());
    }
}

/// Step for parts of a vector of length 1.
pub const UNIT: f64 = 1.0 / 32_767.0;

/// Takes bytes apart again. `None`: there is no more, or it makes no sense.
#[derive(Clone, Copy, Debug)]
pub struct Reader<'a>(pub &'a [u8]);

impl Reader<'_> {
    fn take<const N: usize>(&mut self) -> Option<[u8; N]> {
        let (a, rest) = self.0.split_first_chunk::<N>()?;
        self.0 = rest;
        Some(*a)
    }

    /// See [`Writer::byte`].
    pub fn byte(&mut self) -> Option<u8> {
        self.take::<1>().map(|[x]| x)
    }

    /// See [`Writer::count`].
    pub fn count(&mut self) -> Option<u32> {
        let mut x: u32 = 0;
        for i in 0..5 {
            let b = self.byte()?;
            x |= u32::from(b & 0x7f).checked_shl(7 * i)?;
            if b < 0x80 {
                return Some(x);
            }
        }
        None
    }

    /// See [`Writer::exact`]; only real numbers.
    pub fn exact(&mut self) -> Option<f64> {
        let x = f64::from_le_bytes(self.take()?);
        x.is_finite().then_some(x)
    }

    /// See [`Writer::exact3`].
    pub fn exact3(&mut self) -> Option<Vec3> {
        Some(Vec3::new(self.exact()?, self.exact()?, self.exact()?))
    }

    /// See [`Writer::short`].
    pub fn short(&mut self, step: f64) -> Option<f64> {
        Some(f64::from(i16::from_le_bytes(self.take()?)) * step)
    }

    /// See [`Writer::short3`].
    pub fn short3(&mut self, step: f64) -> Option<Vec3> {
        Some(Vec3::new(
            self.short(step)?,
            self.short(step)?,
            self.short(step)?,
        ))
    }

    /// See [`Writer::long3`].
    pub fn long3(&mut self, step: f64) -> Option<Vec3> {
        let mut one = || Some(f64::from(i32::from_le_bytes(self.take()?)) * step);
        Some(Vec3::new(one()?, one()?, one()?))
    }

    /// See [`Writer::attitude`].
    pub fn attitude(&mut self) -> Option<Attitude> {
        let (v, w) = (self.short3(UNIT)?, self.short(UNIT)?);
        let n = (v.dot(v) + w * w).sqrt();
        (n > 0.5).then(|| Attitude { v: v / n, w: w / n })
    }

    /// See [`Writer::text`].
    pub fn text(&mut self) -> Option<String> {
        let n = usize::from(self.byte()?);
        let (a, rest) = self.0.split_at_checked(n)?;
        self.0 = rest;
        Some(String::from_utf8_lossy(a).into_owned())
    }

    /// See [`Writer::page`].
    pub fn page(&mut self) -> Option<String> {
        let n = self.count()? as usize;
        let (a, rest) = self.0.split_at_checked(n)?;
        self.0 = rest;
        Some(String::from_utf8_lossy(a).into_owned())
    }
}
