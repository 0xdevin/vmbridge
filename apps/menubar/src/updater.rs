//! Keeps this app as new as a VM Bridge on another machine. One on this Mac updates the app itself.

use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};

/// Where install.sh puts the program that installs the app.
fn program() -> Option<PathBuf> {
    let program = PathBuf::from(std::env::var_os("HOME")?).join(".local/bin/vmbridge");
    program.exists().then_some(program)
}

/// Installs the latest app. A newer one replaces this process before it returns, so true means this one is the latest.
/// An app built from source for development is left alone.
pub fn run() -> bool {
    if cfg!(debug_assertions) {
        return false;
    }
    let Some(program) = program() else { return false };
    let mut command = Command::new(program);
    // In a process group of its own, so it does not end with this app.
    command.args(["menubar", "--update"]).process_group(0).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    command.status().is_ok_and(|status| status.success())
}

/// Whether `version` is later than `than`. Text that is not a version never is.
pub fn newer(version: &str, than: Option<&str>) -> bool {
    let parse = |text: &str| -> Option<Vec<u32>> {
        let numbers = text.split('.').map(|part| part.parse().ok()).collect::<Option<Vec<u32>>>()?;
        (numbers.len() == 3).then_some(numbers)
    };
    parse(version).is_some_and(|version| than.and_then(parse).is_none_or(|than| version > than))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_later_version_is_newer() {
        assert!(newer("1.10.0", Some("1.9.3")));
        assert!(newer("1.0.0", None));
        for (version, than) in [("1.9.3", "1.9.3"), ("1.9.3", "1.10.0"), ("dev", "1.0.0"), ("", "1.0.0")] {
            assert!(!newer(version, Some(than)), "{version} than {than}");
        }
    }
}
