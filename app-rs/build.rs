// The version and the release repository live in one place: ../python/rbxpaths.py.
// Fork builds can override UPDATE_REPO / FORMER_REPO via ../fork.json (or FRIDAE_REPO env) without touching
// python/rbxpaths.py so upstream VERSION bumps always merge cleanly.
use std::fs;

fn pick(src: &str, key: &str) -> String {
    for line in src.lines() {
        if let Some(rest) = line.strip_prefix(&format!("{key} = \"")) {
            return rest.split('"').next().unwrap_or("").to_string();
        }
    }
    String::new()
}

fn pick_json(src: &str, key: &str) -> String {
    let needle = format!("\"{key}\"");
    if let Some(idx) = src.find(&needle) {
        let rest = &src[idx + needle.len()..];
        if let Some(colon) = rest.find(':') {
            let val = rest[colon + 1..].trim_start();
            if let Some(inner) = val.strip_prefix('"') {
                return inner.split('"').next().unwrap_or("").to_string();
            }
        }
    }
    String::new()
}

fn main() {
    println!("cargo:rerun-if-changed=../python/rbxpaths.py");
    println!("cargo:rerun-if-changed=../fork.json");
    println!("cargo:rerun-if-env-changed=FRIDAE_REPO");
    println!("cargo:rerun-if-env-changed=FRIDAE_UPDATE_PUBKEY");
    let src = fs::read_to_string("../python/rbxpaths.py").unwrap_or_else(|e| panic!("can't read ../python/rbxpaths.py for the version: {e}"));
    let fork = fs::read_to_string("../fork.json").unwrap_or_default();
    let version = pick(&src, "VERSION");
    let repo = std::env::var("FRIDAE_REPO")
        .ok()
        .filter(|s| !s.is_empty())
        .or_else(|| {
            let v = pick_json(&fork, "update_repo");
            (!v.is_empty()).then_some(v)
        })
        .unwrap_or_else(|| pick(&src, "UPDATE_REPO"));
    let former = {
        let v = pick_json(&fork, "former_repo");
        if !v.is_empty() { v } else { pick(&src, "FORMER_REPO") }
    };
    // a build with no version or no release repository would never update: stop instead
    if version.is_empty() {
        panic!("../python/rbxpaths.py has no VERSION = \"...\" line");
    }
    if repo.is_empty() {
        panic!("no UPDATE_REPO configured in ../fork.json or ../python/rbxpaths.py");
    }
    println!("cargo:rustc-env=FRIDAE_VERSION={version}");
    println!("cargo:rustc-env=FRIDAE_REPO={repo}");
    println!("cargo:rustc-env=FRIDAE_FORMER_REPO={former}");
    let pubkey = std::env::var("FRIDAE_UPDATE_PUBKEY").unwrap_or_else(|_| pick(&src, "UPDATE_PUBKEY"));
    println!("cargo:rustc-env=FRIDAE_UPDATE_PUBKEY={pubkey}");
}
