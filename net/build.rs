//! Derives the version of the protocol from the sources of the rules and of the messages: two
//! sides understand each other only if both were built from the same ones.

use std::path::{Path, PathBuf};
use std::{env, fs};

fn sources(dir: &Path, into: &mut Vec<PathBuf>) {
    println!("cargo:rerun-if-changed={}", dir.display());
    for entry in fs::read_dir(dir).expect("the sources are there") {
        let path = entry.expect("the sources are readable").path();
        if path.is_dir() {
            sources(&path, into);
        } else if path.extension().is_some_and(|x| x == "rs") {
            into.push(path);
        }
    }
}

fn main() {
    let here = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").expect("set by Cargo"));
    let mut files = Vec::new();
    sources(&here.join("src"), &mut files);
    sources(&here.join("../core/src"), &mut files);
    files.sort();
    // FNV-1a. Line endings differ between systems and do not count.
    let mut hash: u32 = 0x811c_9dc5;
    for file in &files {
        for b in fs::read(file).expect("the sources are readable") {
            if b != b'\r' {
                hash = (hash ^ u32::from(b)).wrapping_mul(0x0100_0193);
            }
        }
    }
    println!("cargo:rustc-env=PROTOCOL={hash}");
}
