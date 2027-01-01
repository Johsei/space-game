//! Several players in one world (E-041, E-043).
//!
//! The [`host::Host`] calculates the world, one per room. Each player has a [`client::Client`]
//! that sends the sticks and shows the world as it will be when they arrive there: the own ship
//! by the same rules, everything else by going on as it did. Bytes go in and come out; who
//! carries them is not decided here.
//!
//! A universe (E-049) is a room that never ends: its host starts with a [`book::Member`] for
//! everybody who belongs to it and says which of them have changed.

pub mod book;
pub mod client;
pub mod host;
pub mod ledger;
pub mod message;
pub mod trial;
pub mod wire;

/// Both sides must have the same: made from the sources of the rules and the messages.
#[must_use]
pub fn version() -> u32 {
    env!("PROTOCOL").parse().unwrap_or(0)
}
